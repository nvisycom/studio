<script setup lang="ts">
import CodeView from "./CodeView.vue";
import AddEntityOverlay from "../entities/AddEntityOverlay.vue";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import type {
	AddTextEntityInput,
	AddedTextLocation,
} from "#console/composables/studio/useStudioRedaction";
import { useAddEntity } from "#console/composables/studio/useAddEntity";
import { useDocumentSegments } from "#console/composables/studio/useDocumentSegments";
import { charOffsets } from "#console/composables/studio/useSettledSelection";
import type { StudioViewPhase } from "#console/composables/studio/useStudioView";

/**
 * Preview for non-tabular text files (plain text, JSON, …) in the code view:
 * numbered gutter, syntax highlighting, and entity chips. A studio view (see the
 * shared contract in `useStudioView`); it fetches its own content, runs the
 * formatting/highlight pipeline, and reports its loading `phase` to the host.
 * JSON is prettified + syntax-coloured; other text passes through highlighted.
 *
 * On a complete detection it also lets a reviewer select text and add it as a
 * new entity to redact (a detail-style popover), emitting the byte-offset span
 * + chosen label to the parent.
 */
// Local interfaces (see the note in DocxView on why the view contract is
// declared locally). Mirrors the shared StudioViewProps/Emits, plus `fileKind`.
interface Props {
	/** Blob object URL of the file, or null when nothing is open. */
	contentUrl: string | null;
	/** File extension (e.g. "json", "txt"), driving formatting. */
	fileKind: string;
	/** Detected entities to highlight (byte-offset spans). */
	entities?: TextEntityView[];
	/** Currently focused entity id, for the ring + scroll-into-view. */
	activeEntityId?: string | null;
	/** Whether the reviewer may add entities (the detection is complete). */
	canAdd?: boolean;
}
interface Emits {
	"focus-entity": [id: string];
	/** Mark a selected span as a new entity to redact (byte offsets + label). */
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

// Read the text from its blob URL; re-fetch when the file changes.
const {
	text: textContent,
	isLoading: isLoadingText,
	error: textError,
} = useBlobText(() => props.contentUrl);

// Report the loading phase to the host (which owns the single loader/error UI):
// downloading -> ready, or error.
watch(
	[() => props.contentUrl, isLoadingText, textError, textContent],
	([url, loading, error, text]) => {
		if (!url) emit("phase", { status: "idle" });
		else if (loading) emit("phase", { status: "downloading" });
		else if (error)
			emit("phase", {
				status: "error",
				message: t("studio.preview.textFailed"),
			});
		else if (text != null) emit("phase", { status: "ready" });
	},
	{ immediate: true },
);

/**
 * Where a selection of the file's bytes sits, as the engine reads this file.
 * Plain text decodes to itself, so its bytes are the span; JSON and XML decode
 * to text that isn't the file (values without their syntax), so the selection
 * names the file's own bytes and the engine resolves the text from them.
 */
function selectionLocation(bytes: {
	start: number;
	end: number;
}): AddedTextLocation {
	return props.fileKind === "json" || props.fileKind === "xml"
		? { kind: "source", refs: [bytes] }
		: { kind: "inline", ...bytes };
}

// Text selection → the file's bytes, for the add-a-finding flow.
const codeContainer = ref<HTMLElement | null>(null);
const {
	pending: pendingAdd,
	label: addLabel,
	hintRect,
	pendingEntities,
	cancel: cancelAdd,
	confirm: confirmAdd,
} = useAddEntity({
	container: codeContainer,
	resolve: charOffsets,
	marks: (selection) => [
		{
			location: selectionLocation(
				charRangeToBytes(selection.start, selection.end),
			),
			text: selection.text,
		},
	],
	canAdd: () => props.canAdd,
	add: (input) => emit("add-text-entity", input),
});

// Formatting + highlight pipeline: prettify (JSON), syntax tokens, byte→char and
// span reconciliation — yields the per-line coloured/flagged runs.
const { lines, charRangeToBytes } = useDocumentSegments({
	text: textContent,
	entities: () => [...props.entities, ...pendingEntities.value],
	fileKind: () => props.fileKind,
});
</script>

<template>
  <!-- Loading and error are shown by the host, driven by the `phase` events; the
       readable page width keeps long code/prose lines from running edge to edge. -->
  <div
    v-if="!isLoadingText && !textError"
    ref="codeContainer"
    class="mx-auto w-full max-w-[850px]"
  >
    <CodeView
      :lines="lines"
      :active-entity-id="activeEntityId"
      @focus-entity="emit('focus-entity', $event)"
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
