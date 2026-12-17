<script setup lang="ts">
// biome-ignore-all lint/suspicious/noExplicitAny: SuperDoc's extension ctx and anchor/decoration surfaces are broadly typed; we touch a narrow, guarded slice.
import { toast } from "vue-sonner";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import type { AddTextEntityInput } from "#console/composables/studio/useStudioRedaction";
import type { StudioViewPhase } from "#console/composables/studio/useStudioView";
import { useAddEntity } from "#console/composables/studio/useAddEntity";
import {
	docxParts,
	headerFooterRefIds,
	isRenderedDocxPart,
	occurrenceByteRanges,
	type PaintedSelection,
	paintedSelection,
	paragraphByteRanges,
	runTextIn,
	runTextIndex,
} from "#console/utils/preview";
import AddEntityOverlay from "../entities/AddEntityOverlay.vue";

/**
 * Read-only Word (.docx) preview with detected-entity highlighting. One of the
 * studio views (see the shared contract in `useStudioView`); it reports its
 * loading phase (`downloading` -> `rendering` -> `ready`) so the host shows a
 * single loader.
 *
 * Rendered by SuperDoc in `viewing` mode — a real DOCX layout engine, so
 * pagination, sections, and even/odd headers/footers render faithfully (unlike a
 * plain HTML conversion). Detected entities are highlighted through SuperDoc's
 * decoration API: we locate each entity's text in the document (`doc.query.match`)
 * and paint the matches with the shared entity-chip styling, keyed on category /
 * suppressed / active state.
 *
 * SuperDoc is heavy, so it's dynamically imported the first time a DOCX opens.
 *
 * On a complete detection a reviewer can select text to add it as a finding. A
 * DOCX has no flat text on the client, so the selection is located by the raw
 * bytes of the part's XML that hold it. SuperDoc's painted pages name each
 * paragraph's block (Word's `w14:paraId`), story, and part, so the selection
 * reads as ranges of paragraphs' text (see {@link paintedSelection}), which map
 * onto their `<w:t>` runs (see {@link paragraphByteRanges}); a document without
 * Word's ids falls back to which occurrence of the selected text it is.
 */
// The studio-view contract, declared locally (Vue's defineProps/defineEmits
// macros can't resolve a type imported through the `#console` alias as their
// whole generic — a compiler-sfc limitation — but they resolve a *local*
// interface, and aliased types referenced *inside* it, fine). Mirrors the shared
// `StudioViewProps`/`StudioViewEmits` in `useStudioView`.
interface Props {
	/** Blob object URL of the .docx file, or null when nothing is open. */
	contentUrl: string | null;
	/** Detected entities to highlight (matched by their text). */
	entities?: TextEntityView[];
	/** Currently focused entity id, for the active style + scroll-into-view. */
	activeEntityId?: string | null;
	/** Whether the reviewer may add entities (the detection is complete). */
	canAdd?: boolean;
}
interface Emits {
	"focus-entity": [id: string];
	"add-text-entity": [payload: AddTextEntityInput];
	/** Loading phase, so the host shows the single loader/error. */
	phase: [phase: StudioViewPhase];
}
const props = withDefaults(defineProps<Props>(), {
	entities: () => [],
	activeEntityId: null,
	canAdd: false,
});

const emit = defineEmits<Emits>();

const { t } = useI18n();

const container = ref<HTMLElement | null>(null);

// The live SuperDoc instance and a `refresh` hook the highlight extension exposes
// once it's active, so the component can re-apply highlights without re-mounting.
// The *desired* highlight state lives in these component-scoped refs (the single
// source of truth); the extension reads them via getters, so entities that arrive
// before the extension is ready (detection results load async after mount) still
// paint on the first `onReady`. SuperDoc's public types are broad, so the
// instance is narrowly typed.
let superdoc: { destroy?: () => void } | null = null;
// SuperDoc's document API (selection, search), once the extension is active.
let docApi: any = null;
// Rebuild all highlights (re-run the entity->anchor matching). Costly, so only
// called when the entity set or the file changes.
let refreshHighlights: (() => void) | null = null;
// Re-apply just the active-entity state (repaint the `--active` class + scroll),
// without re-matching. Called when only `activeEntityId` changes.
let applyActive: (() => void) | null = null;
// Pending repaint timers, cleared on teardown so a torn-down instance is never
// invalidated (which would throw uncaught in the timer callback).
let repaintTimers: ReturnType<typeof setTimeout>[] = [];
// Generation guard for the async highlight rebuild. `rebuild` awaits several
// times (story enumeration + one `query.match` per entity per story), so two
// rebuilds can overlap — a new entity set arriving mid-rebuild, or the entity
// watcher racing `onReady`. Each rebuild captures the generation at its start;
// a newer rebuild (or teardown) bumps it, and the older one bails after its next
// `await` instead of replacing anchors with stale matches or scheduling repaints
// against a torn-down instance.
let highlightGeneration = 0;
let desiredEntities: TextEntityView[] = [];
let desiredActiveId: string | null = null;

/** A header or footer story, as SuperDoc's document API addresses it. */
const headerFooterStory = (refId: string) => ({
	kind: "story",
	storyType: "headerFooterPart",
	refId,
});

/** The class the shared entity styling targets (see assets/css/entities.css). */
const CHIP_CLASS = "overlay-chip";

async function render(url: string, target: HTMLElement) {
	teardown();
	emit("phase", { status: "downloading" });
	try {
		// Dynamic import: SuperDoc is large, so it only loads when a DOCX opens.
		const [{ SuperDoc, defineSuperDocExtension }] = await Promise.all([
			import("superdoc"),
			import("superdoc/style.css"),
		]);
		if (props.contentUrl !== url || container.value !== target) return;

		// Fetch the DOCX bytes and wrap them in a real `File` — SuperDoc keys off
		// the name/extension (and MIME type) to recognize a .docx, so a bare Blob
		// from a blob: URL (no name) is not enough.
		const bytes = await (await fetch(url)).arrayBuffer();
		if (props.contentUrl !== url || container.value !== target) return;
		const file = new File([bytes], "document.docx", {
			type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		});
		// Bytes in hand; SuperDoc now lays the document out (the slow phase).
		emit("phase", { status: "rendering" });

		// The highlight extension owns an anchor collection + a decoration provider
		// (SuperDoc's supported pattern). It reads the *desired* highlight state from
		// the component-scoped `desiredEntities` / `desiredActiveId` refs — the single
		// source of truth — so entities that arrive before the extension is ready
		// (detection loads async after mount) still paint on the first `onReady`.
		const HighlightExtension = defineSuperDocExtension({
			id: "studio.entities",
			storage: () => ({}),
			activate(ctx: any) {
				docApi = ctx.doc;
				const anchors = ctx.anchors.collection("studio.entities");
				// Anchor id -> its entity, so the decoration provider can style each
				// match by category / suppressed / active.
				const byAnchor = new Map<string, TextEntityView>();

				ctx.decorations.register({
					id: "studio.entities",
					provide: ({ visible }: any) => {
						return anchors
							.visibleIn(visible)
							.map((anchor: any) => {
								const entity = byAnchor.get(anchor.id);
								if (!entity) return null;
								// Style via classes, not data-* attributes: SuperDoc paints the
								// decoration's `className` reliably, whereas its `data` payload
								// does not surface as the `data-category`/`data-suppressed` DOM
								// attributes entities.css keys off. The category class carries
								// the hue (see the overlay-chip category rules in entities.css); the
								// entity id rides along as data (for click -> focus, read via
								// closest()).
								return {
									type: "text",
									anchor,
									// Everything the DOM needs rides in the className, since
									// SuperDoc paints `className` reliably but its `data` payload
									// does not surface as DOM attributes. The category class drives
									// the hue (entities.css); the `docx-eid-<id>` class carries the
									// entity id for click -> focus (entity ids are UUIDs, safe as
									// class tokens).
									className: [
										CHIP_CLASS,
										`overlay-cat-${entity.category ?? "none"}`,
										`docx-eid-${entity.id}`,
										entity.id === desiredActiveId
											? `${CHIP_CLASS}--active`
											: "",
										entity.suppressed ? `${CHIP_CLASS}--suppressed` : "",
									]
										.filter(Boolean)
										.join(" "),
								};
							})
							.filter(Boolean);
					},
				});

				// The stories to search: the body plus every header/footer part. By
				// default `query.match` only searches the body (`in` omitted), so
				// header/footer entities would be missed; we enumerate the doc's
				// header/footer parts (async) and search each one too.
				const storiesToSearch = async (): Promise<
					({ in?: unknown } | undefined)[]
				> => {
					const stories: ({ in?: unknown } | undefined)[] = [undefined]; // body
					try {
						const listed = await ctx.doc.headerFooters?.parts?.list?.();
						for (const part of listed?.items ?? []) {
							stories.push({ in: headerFooterStory(part.refId) });
						}
					} catch {
						// Header/footer enumeration unavailable — body-only is still valid.
					}
					return stories;
				};

				// Anchor each desired entity where it is: its raw byte refs read, through
				// each part's run-text index, as ranges of paragraphs' text, addressed by
				// Word's paragraph ids. A document without those ids falls back to
				// searching each entity's text, once per distinct text and story; an
				// entity whose refs hold no run text (they point at markup) isn't
				// marked. Async and re-entrant: a newer rebuild (or teardown) bumps
				// `highlightGeneration`, so this one bails after its next `await`
				// rather than replacing anchors with stale ones or scheduling repaints
				// against a torn-down instance.
				const rebuild = async () => {
					const generation = ++highlightGeneration;
					const isCurrent = () => generation === highlightGeneration;
					const next: any[] = [];
					const nextByAnchor = new Map<string, TextEntityView>();
					const mark = (target: unknown, entity: TextEntityView) => {
						try {
							const anchor = ctx.anchors.from(target);
							nextByAnchor.set(anchor.id, entity);
							next.push(anchor);
						} catch {
							// A target SuperDoc can't anchor just isn't marked.
						}
					};

					const zip = await parts().catch(() => null);
					if (!isCurrent()) return;
					const refIds = zip ? headerFooterRefIds(zip) : new Map();
					const searched = new Map<string, TextEntityView[]>();
					for (const entity of desiredEntities) {
						const targets = zip ? targetsOf(entity, zip, refIds) : null;
						if (targets) {
							for (const target of targets) mark(target, entity);
						} else if (entity.text) {
							const same = searched.get(entity.text);
							if (same) same.push(entity);
							else searched.set(entity.text, [entity]);
						}
					}
					if (searched.size) {
						const stories = await storiesToSearch();
						if (!isCurrent()) return;
						for (const [text, entities] of searched)
							for (const story of stories) {
								try {
									const result = await ctx.doc.query.match({
										select: { type: "text", pattern: text },
										...(story ?? {}),
									});
									if (!isCurrent()) return;
									for (const item of result?.items ?? [])
										for (const entity of entities) mark(item.target, entity);
								} catch {
									// A text/story that can't be searched is skipped.
								}
							}
					}
					// Publish atomically: the anchor->entity map and the anchor set are
					// swapped together only once we know this rebuild is still current, so
					// the decoration provider never sees a half-updated pair.
					byAnchor.clear();
					for (const [id, entity] of nextByAnchor) byAnchor.set(id, entity);
					anchors.replace(next);
					ctx.decorations.invalidate("studio.entities");
					// A decoration only paints for anchors in the currently-visible range,
					// and right after a rebuild that range is often still empty (pages
					// paginate asynchronously). Re-invalidate a few times over the next
					// moment so `provide` re-runs once the pages have painted — bounded, so
					// it can't loop. Each fire re-checks the generation, so a timer that
					// outlives its rebuild (a newer one, or teardown) is a no-op; teardown
					// also clears them.
					for (const delay of [50, 200, 500, 1000]) {
						repaintTimers.push(
							setTimeout(() => {
								if (generation === highlightGeneration)
									ctx.decorations.invalidate("studio.entities");
							}, delay),
						);
					}
				};

				// Full rebuild (re-match every entity) — for entity-set / file changes.
				refreshHighlights = () => {
					void rebuild();
				};

				// Active-only update — the anchor set doesn't depend on the focused
				// entity, only the `--active` class does, so just repaint instead of
				// re-matching the whole document on every focus step. Scrolling the
				// focused chip into view (only when off-screen) and anchoring its popover
				// is the dispatcher's job (DocumentPreview.focusChip); the view must
				// NOT also scroll, or the two fight and re-center an already-visible entity.
				applyActive = () => {
					ctx.decorations.invalidate("studio.entities");
				};

				// Paint once the document is ready — reads whatever desired state has
				// arrived by then (possibly after several prop updates). Pages paginate
				// asynchronously after `ready`, so also re-provide on paint: a
				// decoration only renders for ranges in a painted region, and the
				// initial `visibleIn` is empty until the first page paints.
				ctx.onReady(() => {
					// Document is on screen — the host drops its loader.
					emit("phase", { status: "ready" });
					void rebuild();
				});
				ctx.onPaint?.(() => {
					ctx.decorations.invalidate("studio.entities");
				});
			},
		});

		target.replaceChildren();
		target.id =
			target.id || `studio-docx-${Math.random().toString(36).slice(2)}`;
		superdoc = new SuperDoc({
			selector: `#${target.id}`,
			document: file,
			documentMode: "viewing",
			// Read-only preview: hyperlinks must not navigate (a click should focus
			// the entity, not open a mail/web target).
			hyperlinks: false,
			// Disable SuperDoc's built-in loading overlay — the parent preview shows a
			// single loader and keeps it up until we emit `rendered` on `onReady`
			// (SuperDoc's own docs prescribe exactly this handoff when `ui.loading` is
			// off: keep your loader until onReady).
			ui: { loading: false },
			extensions: [HighlightExtension],
		}) as { destroy?: () => void };
	} catch (error) {
		if (props.contentUrl === url) {
			teardown();
			// Release the host's loader even on failure, so it doesn't hang.
			emit("phase", {
				status: "error",
				message: getErrorMessage(error, t("studio.preview.docxFailed")),
			});
		}
		console.error("[studio-docx] SuperDoc render failed", error);
	}
}

function teardown() {
	// Invalidate any in-flight rebuild: bumping the generation makes it bail at its
	// next `await` (before touching the destroyed instance) and turns any repaint
	// timer that outlives this teardown into a no-op.
	highlightGeneration++;
	// Cancel any pending repaint timers before dropping the instance — a fired
	// timer would call `invalidate` on a destroyed SuperDoc and throw uncaught.
	for (const id of repaintTimers) clearTimeout(id);
	repaintTimers = [];
	try {
		superdoc?.destroy?.();
	} catch {
		// best-effort
	}
	superdoc = null;
	docApi = null;
	refreshHighlights = null;
	applyActive = null;
	targetCache = new WeakMap();
}

// Each entity's targets, by its refs (which a keep toggle leaves as they are),
// so a rebuild only places what's new. Dropped with the file.
let targetCache = new WeakMap<object, unknown[] | null>();

/** An entity's targets (see {@link refTargets}), placed once per refs. */
function targetsOf(
	entity: TextEntityView,
	zip: Map<string, Uint8Array>,
	refIds: Map<string, string>,
): unknown[] | null {
	const refs = entity.sourceRefs;
	if (!refs) return null;
	if (!targetCache.has(refs))
		targetCache.set(refs, refTargets(refs, zip, refIds));
	return targetCache.get(refs) ?? null;
}

/**
 * Where raw byte refs sit, as SuperDoc text targets: in each part the document
 * renders, the ranges of paragraphs' text they hold, in that part's story.
 * Empty when they hold no run text (nothing to mark); null when they can't be
 * placed this way (none in a rendered part, a part without Word's paragraph
 * ids, or a story SuperDoc isn't addressed by), so the text is searched
 * instead.
 */
function refTargets(
	allRefs: { part?: string; start: number; end: number }[] | undefined,
	zip: Map<string, Uint8Array>,
	refIds: Map<string, string>,
): unknown[] | null {
	const refs = allRefs?.filter((ref) => isRenderedDocxPart(ref.part));
	if (!refs?.length) return null;
	const byPart = new Map<string, { start: number; end: number }[]>();
	for (const ref of refs) {
		const name = ref.part ?? "word/document.xml";
		const list = byPart.get(name);
		if (list) list.push(ref);
		else byPart.set(name, [ref]);
	}
	const targets: unknown[] = [];
	for (const [name, ranges] of byPart) {
		const bytes = zip.get(name);
		if (!bytes) return null;
		const index = runTextIndex(bytes);
		if (!index.some((p) => p.paraId)) return null;
		const refId = refIds.get(name);
		if (name !== "word/document.xml" && !refId) return null;
		const { segments } = runTextIn(index, ranges);
		if (!segments.length) continue;
		targets.push({
			kind: "text",
			segments,
			...(refId ? { story: headerFooterStory(refId) } : {}),
		});
	}
	return targets;
}

/** The open file's zip entries, shared with the detection's content. */
function parts(): Promise<Map<string, Uint8Array>> {
	const url = props.contentUrl;
	return url
		? docxParts(url)
		: Promise.reject(new Error("No document is open."));
}

/** A painted story as SuperDoc's document API addresses it. */
function storyLocator(story: string): unknown {
	const [kind, refId] = story.split(":");
	return (kind === "header" || kind === "footer") && refId
		? headerFooterStory(refId)
		: undefined;
}

/** Which occurrence of `text` a segment is, as SuperDoc's search counts. */
async function occurrenceOf(
	text: string,
	segment: { blockId: string; range: { start: number } },
	story: unknown,
): Promise<number | null> {
	const result = await docApi?.query.match({
		select: { type: "text", pattern: text },
		...(story ? { in: story } : {}),
	});
	const items: any[] = result?.items ?? [];
	const index = items.findIndex((item) => {
		const first = item.target?.segments?.[0] ?? item.target;
		return (
			first?.blockId === segment.blockId &&
			first?.range?.start === segment.range.start
		);
	});
	return index < 0 ? null : index;
}

// Whitespace aside, whether two texts say the same (a selection's text keeps
// line breaks between paragraphs; their runs don't).
const sameText = (a: string, b: string) =>
	a.replace(/\s+/g, "") === b.replace(/\s+/g, "");

/**
 * A painted selection as the raw bytes of the part's XML that hold it, or null
 * when it can't be placed or the bytes don't hold what was selected. Each
 * paragraph is found by Word's id; a document without them places a
 * single-paragraph selection by occurrence.
 */
async function placeSelection(
	at: PaintedSelection,
	text: string,
): Promise<{ part: string; start: number; end: number }[] | null> {
	const part = (await parts()).get(at.part);
	if (!part || !at.segments.length) return null;
	let ranges: { start: number; end: number }[] | null = null;
	if (at.wordIds) {
		const placed = at.segments.map((seg) =>
			paragraphByteRanges(part, seg.blockId, seg.range),
		);
		if (
			placed.every(Boolean) &&
			sameText(placed.map((p) => p!.text).join(""), text)
		)
			ranges = placed.flatMap((p) => p!.ranges);
	} else if (at.segments.length === 1) {
		const occurrence = await occurrenceOf(
			text,
			at.segments[0]!,
			storyLocator(at.story),
		);
		if (occurrence != null)
			ranges = occurrenceByteRanges(part, text, occurrence);
	}
	return ranges?.length
		? ranges.map((range) => ({ part: at.part, ...range }))
		: null;
}

// Adding a finding: a selection on the painted pages is placed in the part's
// bytes, and its pending mark is highlighted like a finding at those bytes.
const {
	pending: pendingAdd,
	label: addLabel,
	hintRect,
	pendingEntities,
	cancel: cancelAdd,
	confirm: confirmAdd,
} = useAddEntity({
	container,
	resolve: (range) => {
		const at = paintedSelection(container.value ?? document, range);
		return at?.segments.length ? { at } : null;
	},
	marks: async (selection) => {
		const text = selection.text.trim();
		const refs = await placeSelection(selection.at, text);
		return refs ? [{ location: { kind: "source", refs }, text }] : null;
	},
	canAdd: () => props.canAdd,
	add: (input) => emit("add-text-entity", input),
	unplaced: (error) =>
		toast.error(t("studio.preview.addUnplaced"), {
			...(error ? { description: getErrorMessage(error, "") } : {}),
		}),
});
// A pending add belongs to its file.
watch(() => props.contentUrl, cancelAdd);

// The entities the document highlights: the findings, and a pending add.
const highlighted = computed(() =>
	pendingEntities.value.length
		? [...props.entities, ...pendingEntities.value]
		: props.entities,
);

// Keep the desired highlight state in sync with props, and repaint if the
// extension is already live. If it isn't yet (mount in flight), the update is
// still recorded in the refs, so `onReady` picks it up.
watch(
	highlighted,
	(entities) => {
		desiredEntities = entities;
		refreshHighlights?.();
	},
	{ immediate: true },
);
watch(
	() => props.activeEntityId,
	(id) => {
		desiredActiveId = id ?? null;
		// Only the active class + scroll change — no need to re-match every entity.
		applyActive?.();
	},
	{ immediate: true },
);

// Clicks on a highlight bubble up as focus-entity (decorations are painted
// outside Vue's template, so delegate). The entity id is encoded in a
// `docx-eid-<id>` class on the decoration (SuperDoc surfaces the class, not the
// data payload), so read it back from the class list.
function onClick(event: MouseEvent) {
	const targetEl = event.target as HTMLElement;
	// Read-only preview: a click never navigates, even on a hyperlink entity.
	if (targetEl.closest("a[href]")) event.preventDefault();
	const el = targetEl.closest<HTMLElement>(`.${CHIP_CLASS}`);
	const id = [...(el?.classList ?? [])]
		.find((c) => c.startsWith("docx-eid-"))
		?.slice("docx-eid-".length);
	if (id) emit("focus-entity", id);
}

// Render whenever the file (or the container, after mount) changes.
watch(
	[() => props.contentUrl, container],
	([url, target]) => {
		if (!target) return;
		if (!url) {
			teardown();
			emit("phase", { status: "idle" });
			return;
		}
		render(url, target);
	},
	{ immediate: true },
);

onBeforeUnmount(teardown);
</script>

<template>
  <div class="studio-docx-canvas relative h-full overflow-auto">
    <!-- The SuperDoc mount target is ALWAYS present (never behind v-if), so the
         instance mounts into a live element. SuperDoc sizes its own paginated
         surface, so the target grows to content (the canvas above scrolls); a
         min-height keeps it measurable at mount. Loading and error UI are owned
         by the host, driven by the `phase` events this view emits. -->
    <div
      ref="container"
      class="studio-docx min-h-full w-full"
      @click="onClick"
    />

    <!-- Add a missed finding: the card beside the selection, or a hint. -->
    <AddEntityOverlay
      v-model:label="addLabel"
      :rect="pendingAdd?.rect ?? null"
      :hint-rect="hintRect"
      @confirm="confirmAdd"
      @cancel="cancelAdd"
      @dismiss-hint="hintRect = null"
    />
  </div>
</template>

<style scoped>
/* Tint the backdrop the pages sit on to the app's content surface, so the canvas
   matches the rest of the studio. (The page frame and the page spacing are shared
   across the paged previews — see assets/css/preview.css.) */
.studio-docx :deep(.superdoc-layout) {
  background: var(--background);
}

/* Center the pages horizontally. SuperDoc's root (`.superdoc`) is a flex row
   whose page column is page-width and left-aligns when the container is wider;
   center it. */
.studio-docx :deep(.superdoc) {
  justify-content: center;
}

/* Read-only preview: neutralize the live-link chrome (blue + underline) on
   hyperlinks, keeping the text — our own entity chip is the only marker. Clicks
   are handled by `onClick` below (it prevents navigation), so links stay
   pointer-interactive: an entity that IS a link must remain clickable to focus. */
.studio-docx :deep(a[href]) {
  color: inherit !important;
  text-decoration: none !important;
}

/* In dark mode the default light scrollbar glares against the dark backdrop. */
:global(.dark) .studio-docx-canvas {
  scrollbar-color: var(--border) transparent;
}

/* Entity-chip styling (the `.overlay-chip` marker) is shared and lives in
   assets/css/entities.css so every preview stays consistent. */
</style>
