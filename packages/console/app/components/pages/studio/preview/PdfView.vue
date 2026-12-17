<script lang="ts">
import type * as PdfjsLib from "pdfjs-dist";
import type * as PdfjsViewer from "pdfjs-dist/web/pdf_viewer.mjs";
import { loadPdfjs } from "#console/utils/preview";

interface Pdfjs {
	lib: typeof PdfjsLib;
	viewer: typeof PdfjsViewer;
}

let viewerModule: Promise<typeof PdfjsViewer> | null = null;

/**
 * Load pdf.js and its viewer module, once per app. The viewer module takes the
 * library from `globalThis.pdfjsLib` when it loads, which `loadPdfjs` sets, so
 * it's imported after. A failed load is forgotten, so opening a PDF again
 * retries.
 */
async function loadViewer(): Promise<Pdfjs> {
	const lib = await loadPdfjs();
	viewerModule ??= import("pdfjs-dist/web/pdf_viewer.mjs").catch((error) => {
		viewerModule = null;
		throw error;
	});
	return { lib, viewer: await viewerModule };
}
</script>

<script setup lang="ts">
import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import type { PDFPageView, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import type { StudioViewPhase } from "#console/composables/studio/useStudioView";
import type { AddTextEntityInput } from "#console/composables/studio/useStudioRedaction";
import { useAddEntity } from "#console/composables/studio/useAddEntity";
import { pageMarks } from "#console/utils/preview";
import AddEntityOverlay from "../entities/AddEntityOverlay.vue";
import "#console/assets/css/pdf-viewer.css";

/**
 * Read-only PDF preview with detected-entity highlighting. One of the studio
 * views (see the shared contract in `useStudioView`); it reports its loading
 * phase (`downloading` -> `rendering` -> `ready`) so the host shows one loader.
 *
 * Rendered by pdf.js's own viewer, which draws only the pages near the viewport
 * and frees the canvases of pages far from it, so memory stays flat however long
 * the document is. Each page gets a canvas plus pdf.js's text layer, so the
 * reviewer can select and copy the text. Pages fit the pane's width, up to
 * actual size, and refit when the pane resizes.
 *
 * Highlighting is BY GEOMETRY: a PDF entity carries page-normalized boxes
 * (`rects`, 0..1 top-left) on a 1-based `page`, computed upstream from the
 * glyph positions of the same PDF pdf.js renders. Each page's boxes are painted
 * as a percent-positioned overlay when pdf.js renders that page — no
 * cross-extractor offset mapping, so a box lands exactly on the rendered glyphs
 * at any zoom. The overlay is `pointer-events:none` so it never blocks text
 * selection; click → focus is hit-tested against the boxes.
 *
 * On a complete detection a reviewer can select text to add it as a finding:
 * the selection is located the same way, as the boxes its page draws it in
 * (see {@link pageMarks}), and the engine redacts the glyphs inside them.
 *
 * pdf.js is heavy, so it's dynamically imported when a PDF opens.
 */
// The studio-view contract, declared locally (Vue's defineProps/defineEmits
// macros can't resolve a type imported through the `#console` alias as their
// whole generic, but a local interface works). Mirrors the shared
// `StudioViewProps`/`StudioViewEmits`.
interface Props {
	/** Blob object URL of the PDF file, or null when nothing is open. */
	contentUrl: string | null;
	/** Detected entities to highlight (by their page + normalized rects). */
	entities?: TextEntityView[];
	/** Currently focused entity id, for the active style + scroll-into-view. */
	activeEntityId?: string | null;
	/** Whether the reviewer may add entities (the detection is complete). */
	canAdd?: boolean;
}
interface Emits {
	"focus-entity": [id: string];
	/** Mark selected text as a new entity to redact, one per page it's on. */
	"add-text-entity": [payload: AddTextEntityInput];
	/** Loading phase, so the host shows the single loader/error. */
	phase: [phase: StudioViewPhase];
	/** The 1-based pages at least partly on screen, whenever they change. */
	"visible-pages": [pages: number[]];
}
const props = withDefaults(defineProps<Props>(), {
	entities: () => [],
	activeEntityId: null,
	canAdd: false,
});
const emit = defineEmits<Emits>();

const { t } = useI18n();

// pdf.js scrolls its own container (it reads the scroll position to decide
// which pages to draw), which must be absolutely positioned; the pages go in
// the viewer element inside it.
const container = ref<HTMLDivElement | null>(null);
const viewerEl = ref<HTMLDivElement | null>(null);

// One viewer for the view's lifetime; each file swaps its document in.
let viewer: PDFViewer | null = null;
let loadingTask: PDFDocumentLoadingTask | null = null;
let resizeObserver: ResizeObserver | null = null;
let fitHandle: number | null = null;
// Whether the current document's first page is still to be drawn (the loader
// stays up until it is).
let awaitingFirstDraw = false;

/** The class the shared entity styling targets (see assets/css/entities.css). */
const CHIP_CLASS = "overlay-chip";
/** The class on a page's overlay, so a repaint can replace the prior one. */
const LAYER_CLASS = "studio-pdf-highlights";
/** Room on each side of a page when it's fit to the pane's width (px). */
const PAGE_GUTTER = 32;
// Which document is current. Every way one goes stale (another file, none,
// unmounting) passes through `closeDocument`, which ends it, so its late steps
// (a load that fails after another file opened) are ignored.
let generation = 0;

/**
 * The viewer, created on first use. Every draw of a page (first time, after its
 * canvas was freed, after a zoom) replaces the page's contents, so its
 * highlights are painted again then; the first draw of a document also drops
 * the host's loader.
 */
function ensureViewer(
	{ lib, viewer: viewerModule }: Pdfjs,
	target: HTMLDivElement,
	pages: HTMLDivElement,
): PDFViewer {
	if (viewer) return viewer;
	const eventBus = new viewerModule.EventBus();
	viewer = new viewerModule.PDFViewer({
		container: target,
		viewer: pages,
		eventBus,
		// The page frame and spacing come from the shared preview styles.
		removePageBorders: true,
		// Read-only preview: no links, forms, or annotation editing.
		annotationMode: lib.AnnotationMode.DISABLE,
		// The browser shows the text selection, as styled in pdf-viewer.css.
		enableSelectionRendering: false,
	});
	eventBus.on("pagesinit", fit);
	// pdf.js updates its view area after every scroll and zoom it handles.
	eventBus.on("updateviewarea", reportVisiblePages);
	eventBus.on("pagerendered", ({ pageNumber }: { pageNumber: number }) => {
		paintPage(pageNumber);
		if (!awaitingFirstDraw) return;
		awaitingFirstDraw = false;
		emit("phase", { status: "ready" });
	});
	resizeObserver = new ResizeObserver(scheduleFit);
	resizeObserver.observe(target);
	return viewer;
}

async function render(url: string, target: HTMLDivElement, pages: HTMLDivElement) {
	closeDocument();
	const run = generation;
	emit("phase", { status: "downloading" });
	try {
		const loaded = await loadViewer();
		if (run !== generation) return;
		const pdfViewer = ensureViewer(loaded, target, pages);
		// pdf.js reads the blob itself, so the bytes aren't copied on the way in.
		const task = loaded.lib.getDocument({ url });
		loadingTask = task;
		const document = await task.promise;
		if (run !== generation) return;
		// Bytes in hand; pdf.js now lays the pages out and draws the first.
		emit("phase", { status: "rendering" });
		awaitingFirstDraw = true;
		pdfViewer.setDocument(document);
	} catch (error) {
		if (run === generation) {
			closeDocument();
			emit("phase", {
				status: "error",
				message: getErrorMessage(error, t("studio.preview.pdfFailed")),
			});
		}
		console.error("[studio-pdf] render failed", error);
	}
}

/** Fit the page width to the pane, never past actual size. */
function fit() {
	const pdfViewer = viewer;
	const target = container.value;
	if (!pdfViewer || !target || pdfViewer.pagesCount === 0) return;
	const page = pageView(pdfViewer.currentPageNumber);
	if (!page) return;
	// The page's width at scale 1, from its current one.
	const actualWidth = page.viewport.width / pdfViewer.currentScale;
	const available = target.clientWidth - 2 * PAGE_GUTTER;
	const scale = Math.min(1, available / actualWidth);
	// A tiny change (a scrollbar appearing) isn't worth redrawing every page.
	if (scale > 0 && Math.abs(scale - pdfViewer.currentScale) > 0.01)
		pdfViewer.currentScale = scale;
}

// The pages last reported on screen, so an unchanged set isn't reported again.
let visiblePages: number[] = [];

/** Report the pages at least partly inside the scroll pane, when they change. */
function reportVisiblePages() {
	const pdfViewer = viewer;
	const target = container.value;
	if (!pdfViewer || !target) return;
	const view = target.getBoundingClientRect();
	const pages: number[] = [];
	for (let n = 1; n <= pdfViewer.pagesCount; n++) {
		const div = pageView(n)?.div;
		if (!div) continue;
		const rect = div.getBoundingClientRect();
		if (rect.bottom > view.top && rect.top < view.bottom) pages.push(n);
		// Pages run top to bottom, so the rest are below the pane.
		else if (rect.top >= view.bottom) break;
	}
	if (
		pages.length === visiblePages.length &&
		pages.every((n, i) => n === visiblePages[i])
	)
		return;
	visiblePages = pages;
	emit("visible-pages", pages);
}

/** A page's view by its 1-based number (pdf.js leaves it untyped). */
function pageView(pageNumber: number): PDFPageView | undefined {
	return viewer?.getPageView(pageNumber - 1);
}

/** Refit on the next frame, collapsing a burst of resizes into one. */
function scheduleFit() {
	if (fitHandle !== null) cancelAnimationFrame(fitHandle);
	fitHandle = requestAnimationFrame(() => {
		fitHandle = null;
		fit();
	});
}

// Adding a finding: a selection reads as the boxes each page draws it in, a
// mark per page (one page's text is the whole selection; across pages, each
// page's own).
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
		const marks = pageMarks(range);
		return marks.length ? { marks } : null;
	},
	marks: (selection) =>
		selection.marks.map((mark) => ({
			location: { kind: "rendered", page: mark.page, rects: mark.rects },
			text:
				selection.marks.length === 1 ? selection.text.trim() : mark.text,
		})),
	canAdd: () => props.canAdd,
	add: (input) => emit("add-text-entity", input),
});

/** Each page's entities with geometry, so a page paints only its own. */
const entitiesByPage = computed(() => {
	const byPage = new Map<number, TextEntityView[]>();
	for (const entity of [...props.entities, ...pendingEntities.value]) {
		// A source-only or metadata entity carries no page geometry.
		if (entity.page == null || !entity.rects?.length) continue;
		const onPage = byPage.get(entity.page);
		if (onPage) onPage.push(entity);
		else byPage.set(entity.page, [entity]);
	}
	return byPage;
});

/**
 * Paint one page's highlights: a fresh overlay of percent-positioned boxes
 * straight from its entities' rendered geometry. An entity contributes one box
 * per `rect` (page-normalized 0..1, top-left), so a span wrapping several lines
 * yields several boxes. Percent positioning tracks the page as zoom resizes it.
 */
function paintPage(pageNumber: number) {
	const page = pageView(pageNumber)?.div;
	if (!page) return;
	page.querySelector(`:scope > .${LAYER_CLASS}`)?.remove();
	const entities = entitiesByPage.value.get(pageNumber);
	if (!entities) return;
	const overlay = document.createElement("div");
	overlay.className = LAYER_CLASS;
	for (const entity of entities) {
		for (const rect of entity.rects ?? []) {
			// A UnitBoundingBox is normalized (0..1, top-left origin). Skip any
			// rect that isn't — a box positioned at e.g. `-67000%` would paint far
			// off-page and, worse, scrolling it into focus flings the viewer into
			// blank space. Dropping it shows no highlight for that span rather than
			// breaking the preview.
			if (!isUnitRect(rect)) continue;
			overlay.appendChild(highlightBox(entity, rect));
		}
	}
	// The page is `position:relative`, so an `inset:0` overlay sits exactly over
	// it and the boxes' percentages are of the page box the glyphs render in.
	if (overlay.childElementCount > 0) page.appendChild(overlay);
}

/** Repaint every page pdf.js currently has drawn; the rest paint when drawn. */
function paintDrawnPages() {
	for (const page of container.value?.querySelectorAll<HTMLElement>(
		".page[data-loaded]",
	) ?? []) {
		paintPage(Number(page.dataset.pageNumber));
	}
}

/** One highlight box for an entity match, styled + class-tagged like a chip. */
function highlightBox(
	entity: TextEntityView,
	rect: { x: number; y: number; width: number; height: number },
): HTMLElement {
	const box = document.createElement("div");
	// Style via classes (the category class carries the hue, see entities.css).
	box.className = [
		CHIP_CLASS,
		`overlay-cat-${entity.category ?? "none"}`,
		entity.id === props.activeEntityId ? `${CHIP_CLASS}--active` : "",
		entity.suppressed ? `${CHIP_CLASS}--suppressed` : "",
	]
		.filter(Boolean)
		.join(" ");
	// `data-entity` is the shared anchor the other text previews (code/CSV) use:
	// it's what the host's detail popover queries to position itself against the
	// focused entity's chip, and what click → focus hit-tests for.
	box.dataset.entity = entity.id;
	// The pending selection's own style keys on its category attribute.
	if (entity.category === "pending") box.dataset.category = "pending";
	// `pointer-events:none`: the box must NOT capture the pointer, or it would
	// block the pdf.js text layer beneath it from being selected (you could select
	// everywhere except over a detected entity). Click → focus is handled by
	// geometrically hit-testing the click point against the box rects (see
	// `onPointerUp`) — not via the event target, which is the text layer.
	box.style.cssText = `position:absolute; pointer-events:none; left:${
		rect.x * 100
	}%; top:${rect.y * 100}%; width:${rect.width * 100}%; height:${
		rect.height * 100
	}%;`;
	return box;
}

/** Close the current document: its pages, its highlights, and its bytes. */
function closeDocument() {
	generation++;
	awaitingFirstDraw = false;
	visiblePages = [];
	viewer?.setDocument(null);
	// Destroying the task also destroys its document and frees the worker's copy.
	void loadingTask?.destroy();
	loadingTask = null;
}

function teardown() {
	closeDocument();
	if (fitHandle !== null) {
		cancelAnimationFrame(fitHandle);
		fitHandle = null;
	}
	resizeObserver?.disconnect();
	resizeObserver = null;
	viewer = null;
}

// A full repaint when the entity SET changes (detection results load async after
// mount). A focus change must NOT repaint — rebuilding the boxes would destroy the
// one the host's popover just anchored to (snapping it to the corner) and drop the
// box mid-click; instead just move the `--active` class on the existing boxes.
watch(entitiesByPage, paintDrawnPages);
watch(() => props.activeEntityId, applyActive);

// Move the `--active` class to the focused entity's boxes, without rebuilding.
// Scrolling the focused chip into view is the dispatcher's job (it owns the
// popover anchor too), so this only toggles the highlight ring.
function applyActive() {
	const active = `${CHIP_CLASS}--active`;
	for (const box of container.value?.querySelectorAll<HTMLElement>(
		`.${LAYER_CLASS} .${CHIP_CLASS}`,
	) ?? []) {
		box.classList.toggle(active, box.dataset.entity === props.activeEntityId);
	}
}

// Render whenever the file (or the elements, after mount) changes.
watch(
	[() => props.contentUrl, container, viewerEl],
	([url, target, pages]) => {
		if (!target || !pages) return;
		if (!url) {
			closeDocument();
			emit("phase", { status: "idle" });
			return;
		}
		render(url, target, pages);
	},
	{ immediate: true },
);

// Click → focus, without stealing text selection. The highlight boxes are
// `pointer-events:none` so a drag selects the text layer beneath them — which
// also means the click can't be read off the event target, AND `elementsFromPoint`
// won't return the boxes (it skips `pointer-events:none` elements). So: remember
// where the pointer went down, and on pointer-up, if it barely moved (a drag is a
// text selection, left alone), hit-test the point GEOMETRICALLY against each box's
// rect and focus that entity. A later box wins a tie (painted on top).
let downX = 0;
let downY = 0;
/** Max pointer travel (px) still counted as a click rather than a drag-select. */
const CLICK_SLOP = 4;

function onPointerDown(event: PointerEvent) {
	downX = event.clientX;
	downY = event.clientY;
}

function onPointerUp(event: PointerEvent) {
	if (event.button !== 0) return; // primary button only; ignore right/middle
	if (
		Math.abs(event.clientX - downX) > CLICK_SLOP ||
		Math.abs(event.clientY - downY) > CLICK_SLOP
	)
		return; // a drag (text selection), not a click
	const x = event.clientX;
	const y = event.clientY;
	let hit: string | undefined;
	for (const box of container.value?.querySelectorAll<HTMLElement>(
		`.${LAYER_CLASS} [data-entity]`,
	) ?? []) {
		// The pending selection's boxes aren't a finding to focus.
		if (box.dataset.category === "pending") continue;
		const r = box.getBoundingClientRect();
		if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
			hit = box.dataset.entity; // last match wins (topmost paint)
	}
	if (hit) emit("focus-entity", hit);
}

onBeforeUnmount(teardown);
</script>

<template>
  <!-- pdf.js's scroll container (absolutely positioned, as it requires) and its
       viewer element. Both are always present (never behind v-if), so the viewer
       mounts into live elements. Loading and error UI are owned by the host,
       driven by the `phase` events this view emits. -->
  <div
    ref="container"
    class="studio-pdf absolute inset-0 overflow-auto"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
  >
    <div ref="viewerEl" class="pdfViewer" />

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
/* Tint the backdrop the PDF pages sit on to the app's content surface, so the
   canvas matches the rest of the studio. (The page frame and the page spacing are
   shared across the paged previews — see assets/css/preview.css.) */
.studio-pdf {
  background: var(--background);
}

/* The highlight overlay fills the page; its boxes are percent-positioned within
   it, so they track the page as zoom resizes it. `pointer-events:none` (on the
   layer and every box) so the pdf.js text layer beneath stays selectable — click
   → focus is hit-tested in JS, not captured here. */
.studio-pdf :deep(.studio-pdf-highlights) {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
</style>
