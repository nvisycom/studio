<script setup lang="ts">
import { Table, WrapText } from "@lucide/vue";
import CodeView from "./CodeView.vue";
import CsvTable from "./CsvTable.vue";
import { Checkbox } from "#console/components/ui/checkbox";
import { Label } from "#console/components/ui/label";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import { useDocumentSegments } from "#console/composables/studio/useDocumentSegments";
import type { StudioViewPhase } from "#console/composables/studio/useStudioView";
import type { AddTextEntityInput } from "#console/composables/studio/useStudioRedaction";
import { charOffsets } from "#console/composables/studio/useSettledSelection";
import { useAddEntity } from "#console/composables/studio/useAddEntity";
import { type CellMark, cellMark, cellMarkAt } from "#console/utils/preview";
import AddEntityOverlay from "../entities/AddEntityOverlay.vue";

/**
 * CSV preview: a table (default) or the raw syntax-highlighted text, with a
 * toggle and a header-row option. A studio view (see the shared contract in
 * `useStudioView`); it fetches its own content, runs the formatting/highlight
 * pipeline, and reports its loading `phase` to the host. Entities highlight in
 * both views.
 *
 * On a complete detection a reviewer can select text in either view to add it
 * as a finding: a selection inside one cell's value marks that cell, or just
 * the part of it selected.
 */
// Local interfaces (see the note in DocxView on why the view contract is
// declared locally rather than imported as a macro generic). Mirrors the shared
// StudioViewProps/Emits in `useStudioView`.
interface Props {
	/** Blob object URL of the .csv file, or null when nothing is open. */
	contentUrl: string | null;
	/** Detected entities to highlight (byte-offset spans). */
	entities?: TextEntityView[];
	/** Currently focused entity id, for the ring + scroll-into-view. */
	activeEntityId?: string | null;
	/** Whether the reviewer may add entities (the detection is complete). */
	canAdd?: boolean;
}
interface Emits {
	"focus-entity": [id: string];
	/** Mark a selected cell, or part of one, as a new entity to redact. */
	"add-text-entity": [payload: AddTextEntityInput];
	/** Loading phase, so the host shows the single loader/error. */
	phase: [phase: StudioViewPhase];
}
const props = withDefaults(defineProps<Props>(), {
	entities: () => [],
	activeEntityId: null,
	canAdd: false,
});

// Whether the first row is a header. Owned by the page (shared with the audit
// list so it labels rows the same way), so it's a two-way model.
const withHeaders = defineModel<boolean>("withHeaders", { default: true });

const emit = defineEmits<Emits>();

const { t } = useI18n();

// Read the CSV text from its blob URL; re-fetch when the file changes.
const {
	text: textContent,
	isLoading: isLoadingText,
	error: textError,
} = useBlobText(() => props.contentUrl);

// Table (default) or the raw highlighted text.
const view = ref<"table" | "raw">("table");
const showTable = computed(() => view.value === "table");

// Formatting + highlight pipeline (prettify, syntax tokens, byte→char and span
// reconciliation). Yields the formatted text and per-line coloured/flagged runs.
const { lines, parsedCsv } = useDocumentSegments({
	text: textContent,
	entities: () => tableEntities.value,
	fileKind: () => "csv",
});

const cellValue = (row: number, column: number) =>
	parsedCsv.value?.rows[row]?.[column] ?? "";

// A table selection boundary as a cell and a char offset in its value. The
// table tags each cell with its row and column, and each run in it with its
// offset in the value; a boundary on the cell itself is its start or end.
function tablePoint(
	node: Node,
	offset: number,
): { row: number; column: number; at: number } | null {
	const el =
		node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
	const cell = el?.closest<HTMLElement>("td[data-row]");
	if (!el || !cell) return null;
	const row = Number(cell.dataset.row);
	const column = Number(cell.dataset.col);
	const run = el.closest<HTMLElement>("[data-offset]");
	let at: number;
	if (run && cell.contains(run)) {
		const base = Number(run.dataset.offset);
		at =
			node.nodeType === Node.TEXT_NODE
				? base + offset
				: base + (offset > 0 ? (run.textContent?.length ?? 0) : 0);
	} else at = offset === 0 ? 0 : cellValue(row, column).length;
	return { row, column, at };
}

/** A table selection inside one cell, as that cell's mark. */
function tableMark(range: Range): CellMark | null {
	const a = tablePoint(range.startContainer, range.startOffset);
	const b = tablePoint(range.endContainer, range.endOffset);
	if (!a || !b || a.row !== b.row || a.column !== b.column) return null;
	return cellMark(a.row, a.column, cellValue(a.row, a.column), a.at, b.at);
}

/** A raw-text selection inside one cell's value, as that cell's mark. */
function rawMark(range: Range): CellMark | null {
	const chars = charOffsets(range);
	const csv = parsedCsv.value;
	return chars && csv ? cellMarkAt(csv, chars.start, chars.end) : null;
}

/** The column's header, when the first row is one. */
const columnName = (column: number) =>
	withHeaders.value ? parsedCsv.value?.rows[0]?.[column] : undefined;

// Adding a finding: a selection inside one cell's value marks that cell, or
// just the part of it selected.
const content = ref<HTMLElement | null>(null);
const {
	pending: pendingAdd,
	label: addLabel,
	hintRect,
	pendingEntities,
	cancel: cancelAdd,
	confirm: confirmAdd,
} = useAddEntity({
	container: content,
	resolve: (range) => {
		const mark = showTable.value ? tableMark(range) : rawMark(range);
		return mark ? { mark } : null;
	},
	marks: ({ mark, text }) => {
		const name = columnName(mark.column);
		return [
			{
				location: {
					kind: "cell",
					row: mark.row,
					column: mark.column,
					...(name ? { columnName: name } : {}),
					...(mark.span ? { span: mark.span } : {}),
				},
				text: mark.span ? text : cellValue(mark.row, mark.column),
			},
		];
	},
	canAdd: () => props.canAdd,
	add: (input) => emit("add-text-entity", input),
});

// The findings either view highlights, the pending mark among them.
const tableEntities = computed(() => [
	...props.entities,
	...pendingEntities.value,
]);

// Report the loading phase to the host (which shows the single loader/error):
// downloading -> parsing -> ready, or error. The fetch + parse are synchronous
// enough here that `parsing` is brief; the phase still keeps the contract uniform.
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
</script>

<template>
  <!-- Loading and error are shown by the host, driven by the `phase` events
       above; render content once it's ready. -->
  <div
    v-if="!isLoadingText && !textError"
    ref="content"
    class="mx-auto w-full space-y-3"
  >
    <!-- Controls: table/raw toggle + header-row option -->
    <div class="flex items-center justify-between gap-3">
      <div class="inline-flex rounded-md border border-border/50 p-0.5">
        <button
          type="button"
          :aria-pressed="showTable"
          class="flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors"
          :class="
            showTable
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="view = 'table'"
        >
          <Table :size="14" /> {{ t("studio.preview.table") }}
        </button>
        <button
          type="button"
          :aria-pressed="!showTable"
          class="flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors"
          :class="
            !showTable
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="view = 'raw'"
        >
          <WrapText :size="14" /> {{ t("studio.preview.raw") }}
        </button>
      </div>
      <div v-if="showTable" class="flex items-center gap-2">
        <Checkbox id="csv-headers" v-model="withHeaders" />
        <Label
          for="csv-headers"
          class="cursor-pointer text-xs font-normal text-muted-foreground"
        >
          {{ t("studio.preview.withHeaders") }}
        </Label>
      </div>
    </div>

    <!-- Both views use the full width; the raw view keeps CSV rows on one line
         and scrolls horizontally, like the table, rather than wrapping. -->
    <CsvTable
      v-if="showTable && parsedCsv"
      :csv="parsedCsv"
      :with-headers="withHeaders"
      :entities="tableEntities"
      :active-entity-id="activeEntityId"
      @focus-entity="emit('focus-entity', $event)"
    />
    <CodeView
      v-else
      :lines="lines"
      :active-entity-id="activeEntityId"
      :wrap="false"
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
