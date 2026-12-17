import type {
	AudioLocation,
	EditSet,
	ImageLocation,
	TabularLocation,
	TextLocation,
	UnitBoundingBox,
} from "@nvisy/sdk/datatypes";
import type { Ref } from "vue";
import { toast } from "vue-sonner";
import type { RedactionOutput } from "#console/providers/redaction";

export type { RedactionOutput };
import {
	type TextEntityView,
	tabularPlacement,
} from "#console/composables/studio/useTextEntities";
import type { ImageEntityView } from "#console/composables/studio/useImageEntities";
import type { AudioEntityView } from "#console/composables/studio/useAudioEntities";
import type { StudioEntityView } from "#console/composables/studio/useStudioEntities";
import type { StudioDetectionPhase } from "#console/composables/studio/useStudioDetection";

/** Lifecycle of applying redactions to a complete detection. */
export type StudioRedactPhase = "idle" | "redacting" | "done" | "failed";

/**
 * Where a reviewer's added text sits, in the terms its format locates text by:
 *
 * - `inline`: a byte span of the document's text as the engine decodes it,
 *   which for plain text is the file itself.
 * - `source`: byte spans of the file's raw bytes, for a format whose decoded
 *   text isn't the file: a structured file's own bytes (JSON, XML; no `part`),
 *   or a container part's (a DOCX body or header), one per run of the markup
 *   the text runs through. The engine resolves the text from them.
 * - `rendered`: the boxes a PDF page draws the text in (page-normalized, 0..1
 *   from the top left), with no byte span; the engine takes the glyphs inside.
 * - `cell`: a table cell, and the byte span within it when only part of the
 *   cell was marked.
 */
export type AddedTextLocation =
	| { kind: "inline"; start: number; end: number }
	| { kind: "source"; refs: { part?: string; start: number; end: number }[] }
	| { kind: "rendered"; page: number; rects: UnitBoundingBox[] }
	| {
			kind: "cell";
			row: number;
			column: number;
			columnName?: string;
			span?: { start: number; end: number };
	  };

/**
 * An entity the reviewer added by marking text: something the detection
 * missed. `id` is a stable client key (for the highlight and focus); `text` is
 * what was marked, for display.
 */
export interface AddedTextEntity {
	id: string;
	label: string;
	text: string;
	location: AddedTextLocation;
}

/** A reviewer's marked text, confirmed into an {@link AddedTextEntity}. */
export type AddTextEntityInput = Omit<AddedTextEntity, "id">;

/** A marked text's location as a text edit places it (any but a cell). */
function textLocation(
	at: Exclude<AddedTextLocation, { kind: "cell" }>,
): TextLocation {
	switch (at.kind) {
		case "inline":
			return { kind: "inline", span: { start: at.start, end: at.end } };
		case "source":
			return {
				kind: "source",
				refs: at.refs.map((ref) => ({
					...(ref.part ? { part: ref.part } : {}),
					range: { start: ref.start, end: ref.end },
				})),
			};
		case "rendered":
			return { kind: "rendered", page: at.page, rects: at.rects };
	}
}

/** A marked cell's location as a tabular edit places it. */
function cellLocation(
	at: Extract<AddedTextLocation, { kind: "cell" }>,
): TabularLocation {
	return {
		row_index: at.row,
		column_index: at.column,
		...(at.columnName ? { column_name: at.columnName } : {}),
		...(at.span ? { span: at.span } : {}),
	};
}

/**
 * A marked text's location as the highlight sees it: where each preview finds
 * it (byte offsets, source refs, page boxes, or a cell).
 */
export function textPlacement(
	at: AddedTextLocation,
): Pick<
	TextEntityView,
	| "modality"
	| "start"
	| "end"
	| "decoded"
	| "sourceRefs"
	| "page"
	| "rects"
	| "cell"
> {
	switch (at.kind) {
		case "inline":
			return { modality: "text", start: at.start, end: at.end, decoded: true };
		case "source":
			return {
				modality: "text",
				start: at.refs[0]?.start ?? 0,
				end: at.refs.at(-1)?.end ?? 0,
				decoded: false,
				sourceRefs: at.refs,
			};
		case "rendered":
			return {
				modality: "text",
				start: 0,
				end: 0,
				decoded: false,
				page: at.page,
				rects: at.rects,
			};
		case "cell":
			return tabularPlacement(cellLocation(at));
	}
}

/** A bounding box in an image's natural pixel coordinates. */
export interface AddImageBox {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
}

/**
 * An image entity the reviewer added by drawing a box — a region the detection
 * missed. `id` is a stable client key (for the overlay + focus); `box` locates it
 * in the image's natural pixel coordinates; `label` is what the reviewer marked it.
 */
export interface AddedImageEntity {
	id: string;
	label: string;
	box: AddImageBox;
}

/** The drawn-box payload the reviewer confirms into an {@link AddedImageEntity}. */
export interface AddImageEntityInput {
	label: string;
	box: AddImageBox;
}

/** A time span in an audio stream, in seconds from the start. */
export interface AddAudioSpan {
	start: number;
	end: number;
}

/**
 * An audio entity the reviewer added by selecting a time span — a stretch the
 * detection missed. `id` is a stable client key; `span` locates it (seconds);
 * `label` is what the reviewer marked it.
 */
export interface AddedAudioEntity {
	id: string;
	label: string;
	span: AddAudioSpan;
}

/** The selected-span payload the reviewer confirms into an {@link AddedAudioEntity}. */
export interface AddAudioEntityInput {
	label: string;
	span: AddAudioSpan;
}

/** The detection state a redaction applies to (from {@link useStudioDetection}). */
export interface RedactionTarget {
	phase: Ref<StudioDetectionPhase>;
	detectionId: Ref<string | null>;
	detectionFileName: Ref<string | null>;
	/** Every detected finding, for the edits. */
	entities: Ref<StudioEntityView[]>;
	/** The findings in the document's own content, which the preview shows. */
	contentEntities: Ref<StudioEntityView[]>;
	count: Ref<number>;
}

/**
 * Owns the reviewer-edit + redaction side of the studio, applied to a complete
 * detection: the entities kept (suppressed) or added, applying them to produce a
 * redacted output file, and downloading it. Detection is a separate concern (see
 * {@link useStudioDetection}); this reads that detection's state via `target`.
 *
 * Edits and any produced/restored output reset whenever the target detection
 * changes, so nothing leaks across files or detections.
 */
export function useStudioRedaction(target: RedactionTarget) {
	const { t } = useI18n();
	const { resolveLabel } = useLabels();
	const { downloadOutput } = useRedactions();
	// Redaction runs through the injected provider: the server redaction flow, or
	// the on-device engine when offline.
	const { provider: redactionProvider } = useRedactionProvider();
	const { saveBlob } = useFileDownload();
	// Native "redaction created" notification for a LOCAL, in-session run only
	// (a server workspace notifies through its own stream — firing here too would
	// double up). No-op on web / server / when the event is off in the prefs.
	const { notifications: native } = useNativeNotifications();
	const { currentWorkspaceIsLocal } = useWorkspaces();

	function requireRedactionProvider() {
		const p = redactionProvider.value;
		if (!p) throw new Error("No redaction backend available");
		return p;
	}

	const {
		phase,
		detectionId,
		detectionFileName,
		entities,
		contentEntities,
		count,
	} = target;

	// Redaction lifecycle for the current detection, and the redacted output it
	// produced (present once done, so the UI can offer a download).
	const redactPhase = ref<StudioRedactPhase>("idle");
	const redactError = ref("");
	const output = ref<RedactionOutput | null>(null);

	// Ids of entities the reviewer chose to keep (suppress from redaction).
	const suppressed = ref<Set<string>>(new Set());
	// Entities the reviewer added by marking text, to redact what the detection
	// missed: a stable id (for the document highlight and focus), a label, where
	// it is in its format's terms, and the marked text for display.
	let nextAddedId = 0;
	const addedTexts = ref<AddedTextEntity[]>([]);
	// Image entities the reviewer added by drawing a box (region the detection
	// missed) — image-modality adds, kept separate from the text-shaped `added`.
	const addedImages = ref<AddedImageEntity[]>([]);
	// Audio entities the reviewer added by selecting a waveform time span.
	const addedAudios = ref<AddedAudioEntity[]>([]);
	// Span overrides for *detected* audio entities the reviewer adjusted (dragged a
	// region edge): entity id -> corrected span (seconds). Emitted as `retag` edits.
	// Added entities aren't here — their own span is mutated in place.
	const audioSpanOverrides = ref<Map<string, AddAudioSpan>>(new Map());
	// Bumped whenever the edit set changes. A redaction captures it at the start
	// and only publishes its output if it still matches — so an edit made while a
	// redaction is in flight can't be overwritten by that now-stale result.
	let editRevision = 0;

	function resetEdits() {
		suppressed.value = new Set();
		addedTexts.value = [];
		addedImages.value = [];
		addedAudios.value = [];
		audioSpanOverrides.value = new Map();
		nextAddedId = 0;
		editRevision++;
	}

	function resetRedaction() {
		redactPhase.value = "idle";
		redactError.value = "";
		output.value = null;
	}

	// An edit makes any existing or in-flight redaction stale: its output no
	// longer matches the displayed edit set. Bump the revision (so `redact`'s
	// guard discards a result already in flight) and drop the phase back to
	// not-yet-applied, so the reviewer re-runs rather than downloading — or waiting
	// on — a redaction that doesn't match. "idle" needs no reset.
	function invalidateOutput() {
		editRevision++;
		if (redactPhase.value !== "idle") {
			resetRedaction();
		}
	}

	/** Whether an entity is kept (excluded from redaction). */
	function isSuppressed(id: string): boolean {
		return suppressed.value.has(id);
	}

	// Reassign a fresh Set so computeds re-evaluate (Vue doesn't track Set adds).
	function toggleSuppress(id: string) {
		const next = new Set(suppressed.value);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		suppressed.value = next;
		invalidateOutput();
	}

	// Added-entity ids carry a per-modality prefix so a single `removeAdded(id)` can
	// route to the right list. Text uses the bare `added:` prefix (image/audio add
	// their tag after it), so match the more specific prefixes first.
	const IMAGE_ADD_PREFIX = "added:img:";
	const AUDIO_ADD_PREFIX = "added:aud:";

	/** Add a reviewer-marked text entity (its location, label, and text). */
	function addTextEntity(input: AddTextEntityInput) {
		addedTexts.value = [
			...addedTexts.value,
			{ id: `added:${nextAddedId++}`, ...input },
		];
		invalidateOutput();
	}

	/** Add a reviewer-drawn image region (a box + label) to redact. */
	function addImageEntity(input: AddImageEntityInput) {
		addedImages.value = [
			...addedImages.value,
			{ id: `${IMAGE_ADD_PREFIX}${nextAddedId++}`, ...input },
		];
		invalidateOutput();
	}

	/** Add a reviewer-selected audio span (a time span + label) to redact. */
	function addAudioEntity(input: AddAudioEntityInput) {
		addedAudios.value = [
			...addedAudios.value,
			{ id: `${AUDIO_ADD_PREFIX}${nextAddedId++}`, ...input },
		];
		invalidateOutput();
	}

	/** Drop a previously added entity by its id (text, image, or audio). */
	function removeAdded(id: string) {
		if (id.startsWith(IMAGE_ADD_PREFIX)) {
			addedImages.value = addedImages.value.filter((a) => a.id !== id);
		} else if (id.startsWith(AUDIO_ADD_PREFIX)) {
			addedAudios.value = addedAudios.value.filter((a) => a.id !== id);
		} else {
			addedTexts.value = addedTexts.value.filter((a) => a.id !== id);
		}
		invalidateOutput();
	}

	/**
	 * Adjust an audio entity's span (the reviewer dragged a region edge). An added
	 * entity's own span is mutated in place; a detected entity's corrected span is
	 * recorded as an override that `buildEditSet` emits as a `retag` edit.
	 */
	function retagAudioSpan(id: string, span: AddAudioSpan) {
		if (id.startsWith(AUDIO_ADD_PREFIX)) {
			addedAudios.value = addedAudios.value.map((a) =>
				a.id === id ? { ...a, span } : a,
			);
		} else {
			const next = new Map(audioSpanOverrides.value);
			next.set(id, span);
			audioSpanOverrides.value = next;
		}
		invalidateOutput();
	}

	const suppressedCount = computed(
		() => entities.value.filter((e) => suppressed.value.has(e.id)).length,
	);
	/**
	 * How many entities the redaction will actually redact: detected entities
	 * (minus kept ones) plus the ones the reviewer added (text spans, image boxes,
	 * audio spans).
	 */
	const effectiveRedactCount = computed(
		() =>
			count.value -
			suppressedCount.value +
			addedTexts.value.length +
			addedImages.value.length +
			addedAudios.value.length,
	);

	// Reviewer-added entities as highlight-ready views, so the document preview
	// marks them with the same chip treatment as detected ones (colored by the
	// label's category). Their id is a stable synthetic key, not a server id.
	const addedTextEntities = computed<TextEntityView[]>(() =>
		addedTexts.value.map((a) => ({
			id: a.id,
			label: a.label,
			category: resolveLabel(a.label)?.category ?? null,
			confidence: 1,
			text: a.text,
			added: true,
			placement: "page",
			reveal: "mark",
			...textPlacement(a.location),
		})),
	);

	// Detected text/tabular entities in the document's own content (image/audio
	// go to their own overlays). Narrowed off the union by the text modalities explicitly
	// — a `!== "image"` check would wrongly capture audio too.
	const detectedTextEntities = computed<TextEntityView[]>(() =>
		contentEntities.value.filter(
			(e): e is TextEntityView =>
				e.modality === "text" || e.modality === "tabular",
		),
	);

	// Text entities the document highlights: the detected text/tabular ones plus the
	// reviewer's text additions, each flagged with its suppressed state so a kept
	// entity's chip dims (it won't be redacted). This drives the text/DOCX/CSV
	// overlay; the audit panel keeps its own detected-vs-added split.
	const highlightTextEntities = computed<TextEntityView[]>(() =>
		[...detectedTextEntities.value, ...addedTextEntities.value].map((e) => ({
			...e,
			suppressed: suppressed.value.has(e.id),
		})),
	);

	// Reviewer-added image regions as overlay-ready views, so the image preview
	// draws them with the same box treatment as detected image entities.
	const addedImageEntities = computed<ImageEntityView[]>(() =>
		addedImages.value.map((a) => ({
			id: a.id,
			modality: "image",
			label: a.label,
			category: resolveLabel(a.label)?.category ?? null,
			confidence: 1,
			box: a.box,
			added: true,
			placement: "page",
			reveal: "mark",
		})),
	);

	// Image entities the preview overlays: detected image boxes (from the audit)
	// plus the reviewer's drawn boxes, each flagged with its suppressed state so a
	// kept box dims. Detected image entities are narrowed off the union.
	const highlightImageEntities = computed<ImageEntityView[]>(() => {
		const detected = contentEntities.value.filter(
			(e): e is ImageEntityView => e.modality === "image",
		);
		return [...detected, ...addedImageEntities.value].map((e) => ({
			...e,
			suppressed: suppressed.value.has(e.id),
		}));
	});

	// Reviewer-added audio spans as views, so the waveform overlay + the audit list
	// treat them like detected audio entities.
	const addedAudioEntities = computed<AudioEntityView[]>(() =>
		addedAudios.value.map((a) => ({
			id: a.id,
			modality: "audio",
			label: a.label,
			category: resolveLabel(a.label)?.category ?? null,
			confidence: 1,
			span: a.span,
			added: true,
			placement: "page",
			reveal: "mark",
		})),
	);

	// Audio entities the waveform overlays: detected spans (from the audit) plus the
	// reviewer's added spans, suppress-flagged, with any span override applied so the
	// region shows the adjusted bounds. Detected audio entities are narrowed off the
	// union.
	const highlightAudioEntities = computed<AudioEntityView[]>(() => {
		const detected = contentEntities.value.filter(
			(e): e is AudioEntityView => e.modality === "audio",
		);
		return [...detected, ...addedAudioEntities.value].map((e) => {
			const override = audioSpanOverrides.value.get(e.id);
			return {
				...e,
				span: override ?? e.span,
				suppressed: suppressed.value.has(e.id),
			};
		});
	});

	// All reviewer-added entities (any modality) as views, for the audit list's
	// "added by you" band — so a drawn image box / audio span shows there like an
	// added text span.
	const addedEntities = computed<StudioEntityView[]>(() => [
		...addedTextEntities.value,
		...addedImageEntities.value,
		...addedAudioEntities.value,
	]);

	// Assemble the reviewer edits into the redaction EditSet: a `suppress` edit per
	// kept entity (bucketed by modality), a keep choice per kept flagged item of
	// hidden content, and an `add` edit per reviewer-marked span
	// (text) or drawn box (image). Returns undefined when there are no edits, so the
	// redact call omits `edits` (redact exactly as detected).
	function buildEditSet(): EditSet | undefined {
		if (
			suppressed.value.size === 0 &&
			addedTexts.value.length === 0 &&
			addedImages.value.length === 0 &&
			addedAudios.value.length === 0 &&
			audioSpanOverrides.value.size === 0
		)
			return undefined;
		const text: NonNullable<EditSet["text"]> = [];
		const tabular: NonNullable<EditSet["tabular"]> = [];
		const image: NonNullable<EditSet["image"]> = [];
		const audio: NonNullable<EditSet["audio"]> = [];
		// A kept finding is a suppress edit in its own modality's bucket, unless
		// its format flagged it as hidden content: keeping that is a choice to
		// leave the item in.
		const buckets = { text, tabular, image, audio };
		const keepHidden: { id: string }[] = [];
		for (const entity of entities.value) {
			if (!suppressed.value.has(entity.id)) continue;
			if (entity.flagged) keepHidden.push({ id: entity.id });
			else buckets[entity.modality].push({ kind: "suppress", id: entity.id });
		}
		for (const a of addedTexts.value) {
			if (a.location.kind === "cell")
				tabular.push({
					kind: "add",
					label: a.label,
					location: cellLocation(a.location),
				});
			else
				text.push({
					kind: "add",
					label: a.label,
					location: textLocation(a.location),
				});
		}
		for (const a of addedImages.value) {
			// A drawn box is an image `add` located by its bounding box in the image's
			// natural pixel coordinates.
			const location: ImageLocation = {
				bounding_box: {
					min: { x: a.box.minX, y: a.box.minY },
					max: { x: a.box.maxX, y: a.box.maxY },
				},
			};
			image.push({ kind: "add", label: a.label, location });
		}
		// The API's TimeSpan is microseconds; the reviewer's spans are in seconds.
		const audioLocation = (span: AddAudioSpan): AudioLocation => ({
			span: {
				start_us: Math.round(span.start * 1e6),
				end_us: Math.round(span.end * 1e6),
			},
		});
		for (const a of addedAudios.value) {
			// A selected span is an audio `add` located by its time span.
			audio.push({
				kind: "add",
				label: a.label,
				location: audioLocation(a.span),
			});
		}
		for (const [id, span] of audioSpanOverrides.value) {
			// A dragged edge on a *detected* entity is a `retag` correcting its location.
			audio.push({ kind: "retag", id, location: audioLocation(span) });
		}
		const set: EditSet = {};
		if (text.length) set.text = text;
		if (tabular.length) set.tabular = tabular;
		if (image.length) set.image = image;
		if (audio.length) set.audio = audio;
		if (keepHidden.length) set.hidden = { choose: { keep: keepHidden } };
		return Object.keys(set).length ? set : undefined;
	}

	// Redaction is offered once a detection is complete (and isn't already
	// redacting).
	const canRedact = computed(
		() =>
			phase.value === "complete" &&
			!!detectionId.value &&
			redactPhase.value !== "redacting",
	);

	/**
	 * Apply redactions to the complete detection, producing its redacted output
	 * file. On success `output` carries the file to download; guarded so a stale
	 * result (the target detection changed mid-request) can't overwrite newer state.
	 */
	async function redact() {
		const detection = detectionId.value;
		if (!detection || redactPhase.value === "redacting") return;
		// Capture the edit set this run is for; if the reviewer edits mid-request,
		// the revision moves and we drop the now-stale result.
		const revision = editRevision;
		redactPhase.value = "redacting";
		redactError.value = "";
		try {
			const result = await requireRedactionProvider().produce({
				detectionId: detection,
				edits: buildEditSet(),
				name: detectionFileName.value ?? detection,
			});
			// The target detection changed, or the edits moved on — drop this stale
			// result rather than publishing output that doesn't match the panel.
			if (detectionId.value !== detection || editRevision !== revision) return;
			output.value = result;
			redactPhase.value = "done";
			if (currentWorkspaceIsLocal.value) {
				native.value.emit?.("redaction.created", {
					title: t("studio.notify.redactionCreated.title"),
					body: t("studio.notify.redactionCreated.body", {
						name: detectionFileName.value ?? detection,
					}),
				});
			}
		} catch (err) {
			if (detectionId.value !== detection || editRevision !== revision) return;
			redactPhase.value = "failed";
			redactError.value = getErrorMessage(err, t("studio.audit.redactFailed"));
		}
	}

	/** Download the redacted output produced by {@link redact}. */
	async function downloadRedacted() {
		const out = output.value;
		if (!out) return;
		try {
			if (out.kind === "server") {
				await downloadOutput(out.fileId, out.fileName);
			} else {
				// Local redaction returns bytes directly — save them natively.
				await saveBlob(new Blob([out.bytes as BlobPart]), out.fileName);
			}
		} catch (err) {
			// The server says why a download is refused (held for a review, replaced
			// by another approved redaction, or no permission); on desktop the native
			// save can fail too. Either way, surface the reason.
			toast.error(t("studio.audit.downloadFailed"), {
				description: getErrorMessage(err, t("common.errors.tryAgain")),
			});
		}
	}

	// Whenever the target detection changes, reset edits + output and — for a
	// detection that already has a redaction — restore its output so the panel
	// offers the download without re-running. Dropped if, mid-lookup, the
	// detection changes, the reviewer edits, or a redaction starts.
	watch(
		detectionId,
		async (id) => {
			resetEdits();
			resetRedaction();
			if (!id) return;
			const revision = editRevision;
			try {
				const restored = await requireRedactionProvider().findLatest(
					id,
					detectionFileName.value ?? undefined,
				);
				if (
					detectionId.value !== id ||
					editRevision !== revision ||
					redactPhase.value !== "idle"
				)
					return;
				if (restored) {
					output.value = restored;
					redactPhase.value = "done";
				}
			} catch {
				// No restorable redaction; leave it as not-yet-applied.
			}
		},
		{ immediate: true },
	);

	return {
		redactPhase,
		redactError,
		output,
		canRedact,
		redact,
		downloadRedacted,
		suppressed,
		isSuppressed,
		toggleSuppress,
		addTextEntity,
		addImageEntity,
		addAudioEntity,
		retagAudioSpan,
		removeAdded,
		addedEntities,
		highlightTextEntities,
		highlightImageEntities,
		highlightAudioEntities,
		suppressedCount,
		effectiveRedactCount,
	};
}
