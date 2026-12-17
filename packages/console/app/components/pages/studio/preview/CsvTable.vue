<script setup lang="ts">
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import {
	type ParsedCsv,
	byteOffsetToChar,
	joinRuns,
	overlayRuns,
} from "#console/utils/preview";

const props = withDefaults(
	defineProps<{
		/** The parsed CSV the view already holds. */
		csv: ParsedCsv;
		/** Treat the first row as a header row rather than data. */
		withHeaders?: boolean;
		entities?: TextEntityView[];
		activeEntityId?: string | null;
	}>(),
	{ withHeaders: true, entities: () => [], activeEntityId: null },
);

const emit = defineEmits<{ "focus-entity": [id: string] }>();

const { labelName } = useLabels();

// Header labels (when enabled) and the data rows beneath them, each tagged with
// its original CSV row index so entity cell coords still line up.
const headers = computed<string[] | null>(() =>
	props.withHeaders ? (props.csv.rows[0] ?? []) : null,
);
const dataRows = computed<{ row: number; cells: string[] }[]>(() => {
	const start = props.withHeaders ? 1 : 0;
	return props.csv.rows.slice(start).map((cells, i) => ({
		row: start + i,
		cells,
	}));
});

// Entities indexed by "row,col" so each cell can find its detections fast.
const byCell = computed(() => {
	const map = new Map<string, TextEntityView[]>();
	for (const e of props.entities) {
		if (!e.cell) continue;
		const key = `${e.cell.row},${e.cell.column}`;
		const list = map.get(key);
		if (list) list.push(e);
		else map.set(key, [e]);
	}
	return map;
});

/**
 * Split a cell's value into runs at every edge of the findings in it, so
 * overlapping findings each keep their own text (see {@link overlayRuns}), and
 * join the highlighted ones that meet. Entity offsets are UTF-8 byte ranges
 * *within the cell* (an unset end is the whole cell); they're converted to
 * chars before slicing, and any that don't fit are skipped (defensive). Each
 * run's `start` is its char offset in the value, which a selection resolves
 * against.
 */
function cellParts(row: number, col: number, value: string) {
	const spans = (byCell.value.get(`${row},${col}`) ?? [])
		.map((e) => ({
			e,
			start: byteOffsetToChar(value, e.start),
			end: Number.isFinite(e.end)
				? byteOffsetToChar(value, e.end)
				: value.length,
		}))
		.filter((s) => s.start >= 0 && s.end <= value.length && s.end > s.start);
	return joinRuns(
		overlayRuns(value.length, spans).map((run) => ({
			...run,
			text: value.slice(run.start, run.end),
		})),
	);
}
</script>

<template>
  <div class="csv-table overflow-auto rounded-lg border border-border/60 bg-card">
    <!-- w-full with the default auto layout: columns size to content, and any
         width left over is distributed across them so the table fills the card
         (no dead strip) without a spacer; it still overflows + scrolls when the
         content is wider than the container. -->
    <table class="w-full border-collapse text-xs">
      <thead v-if="headers">
        <tr>
          <th class="num-col" aria-hidden="true" />
          <th
            v-for="(head, c) in headers"
            :key="c"
            class="whitespace-nowrap border-b border-border/60 bg-muted/40 px-3 py-2 text-left font-semibold text-foreground"
          >
            {{ head }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(line, i) in dataRows"
          :key="line.row"
          class="hover:bg-muted/20"
        >
          <!-- Row-number gutter (data-relative when headers are on) -->
          <td class="num-col select-none text-right text-muted-foreground/50 tabular-nums">
            {{ withHeaders ? i + 1 : line.row + 1 }}
          </td>
          <td
            v-for="c in csv.columns"
            :key="c - 1"
            :data-row="line.row"
            :data-col="c - 1"
            class="whitespace-nowrap border-b border-border/40 px-3 py-1.5 align-top font-mono text-foreground"
          >
            <template
              v-for="(part, pi) in cellParts(line.row, c - 1, line.cells[c - 1] ?? '')"
              :key="pi"
            ><button
                v-if="part.entity"
                type="button"
                :data-entity="part.entity.id"
                :data-entities="part.entityIds.join(' ')"
                :data-category="part.entity.category ?? undefined"
                :data-suppressed="part.suppressed || undefined"
                :data-stacked="part.entityIds.length > 1 || undefined"
                :data-join-start="part.joinStart || undefined"
                :data-join-end="part.joinEnd || undefined"
                :data-offset="part.start"
                :title="labelName(part.entity.label)"
                class="chip"
                :class="{
                  'chip--active':
                    !!activeEntityId && part.entityIds.includes(activeEntityId),
                }"
                @click="emit('focus-entity', part.entity.id)"
              >{{ part.text }}</button><span
                v-else
                :data-offset="part.start"
              >{{ part.text }}</span></template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
/* Entity-chip styling (the marker underline) is shared and lives in
   assets/css/entities.css so every preview stays consistent. */

/* Use a thin non-overlay scrollbar so it reserves its own track instead of
   floating over the last row and hiding cells (macOS overlay scrollbars).
   scrollbar-gutter keeps the layout stable whether or not it's shown. */
.csv-table {
	scrollbar-gutter: stable;
	scrollbar-width: thin;
	scrollbar-color: var(--color-border) transparent;
	/* Breathing room between the last row and the scrollbar track. */
	padding-bottom: 0.5rem;
}
.csv-table::-webkit-scrollbar {
	height: 10px;
	width: 10px;
}
.csv-table::-webkit-scrollbar-thumb {
	background: var(--color-border);
	border-radius: 9999px;
	border: 3px solid transparent;
	background-clip: content-box;
}
.csv-table::-webkit-scrollbar-track {
	background: transparent;
}
.num-col {
	width: 3rem;
	padding: 0.375rem 0.75rem;
	border-bottom: 1px solid var(--color-border);
	border-right: 1px solid var(--color-border);
	background-color: color-mix(in oklab, var(--color-muted) 20%, transparent);
}
</style>
