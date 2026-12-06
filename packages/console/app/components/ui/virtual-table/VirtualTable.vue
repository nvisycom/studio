<script setup lang="ts" generic="TRow extends { id: string }">
import { HeaderSocket } from "#console/components/layout/header";
import EmptyState from "#console/components/shared/EmptyState.vue";
import { ref, computed, nextTick, onScopeDispose, watch } from "vue";
import type { VNodeChild, ComponentPublicInstance } from "vue";
import { ArrowUp, ArrowDown, ArrowUpDown, Loader2 } from "@lucide/vue";
import { FlexRender, useTable } from "@tanstack/vue-table";
import { useResizeObserver } from "@vueuse/core";
import { useVirtualizer } from "@tanstack/vue-virtual";
import { Button } from "#console/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
	SheetDescription,
} from "#console/components/ui/sheet";
import TableFilter from "./TableFilter.vue";
import TableToolbar from "./TableToolbar.vue";
import { createReusableTemplate } from "@vueuse/core";
import TableViewOptions from "./TableViewOptions.vue";
import type { TableFilterField, VirtualTableSort } from "./filters";
import { tableFeatureSet } from "./features";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#console/components/ui/table";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "#console/components/ui/dropdown-menu";
import RowActionItems from "#console/components/pages/RowActionItems.vue";
import type { RowAction } from "#console/components/pages/RowActionItems.vue";
import type { BulkAction } from "#console/components/pages/RowActions.vue";
import type { Selection } from "#console/composables/useSelection";
import { useColumns } from "./useColumns";
import type { VirtualColumn, VirtualTableEmpty } from "./columns";

// A virtualized table (TanStack Table v9 core + vue-virtual) driven by the
// declarative VirtualColumn descriptor. Only the features we use are enabled —
// The enabled TanStack feature set lives in features.ts (shared with
// useColumns). Everything not enabled there — sorting, filtering, expanding —
// is out; selection, actions, and paging are handled here, not by TanStack.

const props = withDefaults(
	defineProps<{
		rows: TRow[];
		/** Cursor pagination state; omit to retain event-only paging. */
		hasMore?: boolean;
		loadingMore?: boolean;
		loading?: boolean;
		/** Additional caller-owned filters included in the toolbar reset affordance. */
		activeFilterCount?: number;
		columns: VirtualColumn<TRow>[];
		/** Optional schema-driven filters; values are emitted, never applied to a loaded page. */
		filterFields?: TableFilterField[];
		showToolbar?: boolean;
		showFooter?: boolean;
		/** The title shown by the optional row-details slot. */
		detailsTitle?: (row: TRow) => string;
		/** Multi-select state (adds the leading checkbox column when present). */
		selection?: Selection;
		/** Guards which rows are selectable (mirrors useSelection's isSelectable). */
		isSelectable?: (row: TRow) => boolean;
		/** Per-row actions (adds the trailing ⋯ column + right-click context menu). */
		rowActions?: (row: TRow) => RowAction[];
		/**
		 * Bulk action shown in the right-click menu when the clicked row is part of a
		 * multi-row selection. Requires `selection`.
		 */
		bulkAction?: (selected: Set<string>) => BulkAction;
		/** Accessible label for the ⋯ trigger. */
		menuLabel?: string;
		/** Row pixel height for the virtualizer. */
		rowHeight?: number;
		/** Overscan rows rendered beyond the viewport. */
		overscan?: number;
		/**
		 * Caps the scroll viewport so the table virtualizes inside a growing layout
		 * (e.g. a Card). Any CSS length, e.g. "60vh". Omit when the table already
		 * fills a bounded flex parent (files/team pages).
		 */
		maxHeight?: string;
		/** Shared empty-state tile (omit to render nothing when empty). */
		empty?: VirtualTableEmpty;
		/**
		 * `page` runs edge to edge in the content panel, the toolbar and footer on
		 * hairlines; `inset` boxes the table, for one nested in a page.
		 */
		variant?: "page" | "inset";
	}>(),
	{
		hasMore: undefined,
		variant: "page",
		filterFields: () => [],
		showToolbar: true,
		showFooter: true,
	},
);

const emit = defineEmits<{
	"load-more": [];
	/** Fired on row click; default behavior toggles selection when present. */
	"row-click": [row: TRow];
	"reset-filters": [];
	/** Fired on row double-click, for a primary "open" action (no default). */
	"row-dblclick": [row: TRow];
}>();

const slots = defineSlots<
	Record<`cell-${string}`, (props: { row: TRow }) => unknown> & {
		/** Optional CTA shown under the empty-state text (e.g. "Clear filters"). */
		"empty-action"?: () => unknown;
		/** Options the table adds to the top of its Display menu, e.g. ordering. */
		"display-options"?: () => unknown;
		toolbar?: () => unknown;
		"toolbar-search"?: () => unknown;
		"toolbar-filters"?: () => unknown;
		"toolbar-actions"?: () => unknown;
		"row-details"?: (props: { row: TRow; close: () => void }) => unknown;
		footer?: (props: { loaded: number; selected: number }) => unknown;
	}
>();

const { t } = useI18n();

const hiddenColumns = defineModel<string[]>("hiddenColumns", {
	default: () => [],
});
const columnWidths = defineModel<Record<string, number>>("columnWidths", {
	default: () => ({}),
});
const density = defineModel<"comfortable" | "compact">("density", {
	default: "comfortable",
});
const filters = defineModel<Record<string, string>>("filters", {
	default: () => ({}),
});
const sort = defineModel<VirtualTableSort | null>("sort", { default: null });
const activeRowId = defineModel<string | null>("activeRowId", {
	default: null,
});
const visibleColumns = computed(() => {
	const visible = props.columns.filter(
		(column) =>
			column.hideable === false || !hiddenColumns.value.includes(column.key),
	);
	return visible.length ? visible : props.columns.slice(0, 1);
});
const viewColumns = computed(() =>
	props.columns.map((column) => ({
		key: column.key,
		label: column.header ?? column.key,
		visible: visibleColumns.value.some((visible) => visible.key === column.key),
		hideable: column.hideable !== false,
	})),
);
function toggleColumn(key: string) {
	const column = viewColumns.value.find((column) => column.key === key);
	if (
		!column?.hideable ||
		(column.visible && visibleColumns.value.length === 1)
	)
		return;
	hiddenColumns.value = column.visible
		? [...hiddenColumns.value, key]
		: hiddenColumns.value.filter((value) => value !== key);
}
function filterProps({ key: _key, ...attributes }: TableFilterField) {
	return attributes;
}
function filterValue(field: TableFilterField) {
	return filters.value[field.key] ?? field.defaultValue ?? "all";
}
function updateFilter(field: TableFilterField, value: string) {
	const next = { ...filters.value };
	if (value === (field.defaultValue ?? "all")) delete next[field.key];
	else next[field.key] = value;
	filters.value = next;
}
const activeFilters = computed(
	() =>
		props.filterFields.filter(
			(field) => filterValue(field) !== (field.defaultValue ?? "all"),
		).length,
);
// One model write: with v-model, `filters` only reflects a write after the
// parent re-renders, so per-field writes in a loop would each start from the
// stale model and only the last reset would stick.
function resetFilters() {
	emit("reset-filters");
	const next = { ...filters.value };
	for (const field of props.filterFields) delete next[field.key];
	filters.value = next;
}
function toggleSort(key: string) {
	sort.value =
		sort.value?.key !== key
			? { key, direction: "asc" }
			: sort.value.direction === "asc"
				? { key, direction: "desc" }
				: null;
}
const effectiveRowHeight = computed(
	() => props.rowHeight ?? (density.value === "compact" ? 34 : 42),
);
const selectedCount = computed(() => props.selection?.selected.value.size ?? 0);
function clearSelection() {
	if (props.selection) props.selection.selected.value = new Set();
}
const resize = ref<{ key: string; x: number; width: number } | null>(null);
function setColumnWidth(key: string, width: number) {
	const column = props.columns.find((column) => column.key === key);
	columnWidths.value = {
		...columnWidths.value,
		[key]: Math.round(
			Math.max(
				column?.minWidth ?? 80,
				Math.min(column?.maxWidth ?? 1200, width),
			),
		),
	};
}
function resetColumnWidth(key: string) {
	const next = { ...columnWidths.value };
	delete next[key];
	columnWidths.value = next;
}
function startResize(event: PointerEvent, key: string) {
	const handle = event.currentTarget as HTMLElement;
	resize.value = {
		key,
		x: event.clientX,
		width: handle.closest("th")!.getBoundingClientRect().width,
	};
	handle.setPointerCapture(event.pointerId);
	event.preventDefault();
	event.stopPropagation();
}
function moveResize(event: PointerEvent) {
	if (resize.value)
		setColumnWidth(
			resize.value.key,
			resize.value.width + event.clientX - resize.value.x,
		);
}
function keyboardResize(event: KeyboardEvent, key: string) {
	if (event.key === "Home") {
		event.preventDefault();
		resetColumnWidth(key);
		return;
	}
	if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
	event.preventDefault();
	event.stopPropagation();
	const width = (event.currentTarget as HTMLElement)
		.closest("th")!
		.getBoundingClientRect().width;
	setColumnWidth(key, width + (event.key === "ArrowRight" ? 10 : -10));
}
function columnStyle(key: string) {
	if (key === "__select" || key === "__actions") return { width: "40px" };
	const width = columnWidths.value[key];
	const declared = visibleColumns.value.find(
		(column) => column.key === key,
	)?.width;
	return {
		width: width
			? `${width}px`
			: declared?.startsWith("w-")
				? undefined
				: declared,
	};
}
function columnDescriptor(key: string) {
	return visibleColumns.value.find((column) => column.key === key);
}
const lastDetailRowId = ref<string | null>(null);
watch(activeRowId, (id) => {
	if (id) lastDetailRowId.value = id;
});
function restoreDetailFocus() {
	const index = props.rows.findIndex((row) => row.id === lastDetailRowId.value);
	if (index >= 0) void focusRow(index);
}
const activeRow = computed(
	() => props.rows.find((row) => row.id === activeRowId.value) ?? null,
);
const detailOpen = computed({
	get: () => !!activeRow.value && !!slots["row-details"],
	set: (open: boolean) => {
		if (!open) activeRowId.value = null;
	},
});
const activeRowIndex = computed(() =>
	props.rows.findIndex((row) => row.id === activeRowId.value),
);
function moveDetail(delta: number) {
	const row = props.rows[activeRowIndex.value + delta];
	if (row) activeRowId.value = row.id;
}
function openRow(row: TRow) {
	if (slots["row-details"]) activeRowId.value = row.id;
	emit("row-dblclick", row);
}

const canSelect = (row: TRow) => props.isSelectable?.(row) ?? true;

// Columns (select + data + actions) are assembled in a helper; cells render via
// the shared renderCell dispatcher. See useColumns.ts / cells.ts.
const columnDefs = useColumns<TRow>({
	columns: () => visibleColumns.value,
	compact: () => density.value === "compact",
	selection: () => props.selection,
	canSelect,
	rowActions: () => props.rowActions,
	menuLabel: () => props.menuLabel ?? t("common.openMenu"),
	renderCustom: (row, key) =>
		(slots[`cell-${key}`]?.({ row }) ?? null) as VNodeChild,
});

// The table's minimum usable width: each fixed column keeps its px width, each
// flex column (no width, e.g. name) gets a readable floor, plus the leading
// checkbox / trailing actions gutters. The table stays `w-full` and fills the
// container above this; below it, the scroll container scrolls horizontally
// instead of crushing the columns into one another.
const FLEX_COLUMN_MIN = 200; // readable floor for an auto-sized column (e.g. name)
const GUTTER_WIDTH = 40; // checkbox / actions columns
const minTableWidth = computed(() => {
	let width = 0;
	if (props.selection) width += GUTTER_WIDTH;
	if (props.rowActions) width += GUTTER_WIDTH;
	for (const col of visibleColumns.value) {
		const px = col.width?.endsWith("px")
			? Number.parseInt(col.width, 10)
			: undefined;
		width += columnWidths.value[col.key] ?? px ?? FLEX_COLUMN_MIN;
	}
	return width;
});

// ── TanStack table (core only) + virtualizer ──────────────────────────────

const table = useTable({
	features: tableFeatureSet,
	get data() {
		return props.rows;
	},
	get columns() {
		return columnDefs.value;
	},
	getRowId: (row: TRow) => row.id,
});

const containerRef = ref<HTMLDivElement | null>(null);
const headerElement = ref<HTMLElement | null>(null);
const headerHeight = ref(40);
function measureHeader(header: Element | ComponentPublicInstance | null) {
	const element = header && ("$el" in header ? header.$el : header);
	headerElement.value = element instanceof HTMLElement ? element : null;
}
let headerResizeFrame: number | undefined;
useResizeObserver(headerElement, () => {
	if (!headerElement.value) return;
	const height = headerElement.value.getBoundingClientRect().height;
	if (headerResizeFrame != null) cancelAnimationFrame(headerResizeFrame);
	headerResizeFrame = requestAnimationFrame(() => {
		headerHeight.value = height;
	});
});
onScopeDispose(() => {
	if (headerResizeFrame != null) cancelAnimationFrame(headerResizeFrame);
});

// When there are no rows, the empty state renders in place of the table so it
// can fill and center in the available height (instead of a short cell clinging
// to the top). Only when an `empty` descriptor was provided.
const isEmpty = computed(() => props.rows.length === 0 && !!props.empty);

const rowVirtualizer = useVirtualizer(
	computed(() => ({
		count: table.getRowModel().rows.length,
		useAnimationFrameWithResizeObserver: true,
		paddingStart: headerHeight.value,
		scrollPaddingStart: headerHeight.value,
		getItemKey: (index: number) => table.getRowModel().rows[index]?.id ?? index,
		getScrollElement: () => containerRef.value,
		estimateSize: () => effectiveRowHeight.value,
		overscan: props.overscan ?? 5,
	})),
);

watch(effectiveRowHeight, () => rowVirtualizer.value.measure());

function measureRow(row: Element | ComponentPublicInstance | null) {
	const element = row && ("$el" in row ? row.$el : row);
	if (element instanceof HTMLElement)
		rowVirtualizer.value.measureElement(element);
}

const virtualRows = computed(() => rowVirtualizer.value.getVirtualItems());
// The row Tab lands on: the focused row while it's rendered, otherwise the first
// rendered row, so scrolling the focused row out never leaves the table without
// a keyboard entry point.
const tabStopIndex = computed(() => {
	const rows = virtualRows.value;
	return rows.some((r) => r.index === focusedIndex.value)
		? focusedIndex.value
		: rows[0]?.index;
});
const paddingTop = computed(() =>
	Math.max(
		0,
		(virtualRows.value[0]?.start ?? headerHeight.value) - headerHeight.value,
	),
);
const paddingBottom = computed(() => {
	const total = rowVirtualizer.value.getTotalSize();
	const last = virtualRows.value.at(-1)?.end ?? 0;
	return virtualRows.value.length ? total - last : 0;
});

// ── Interaction ────────────────────────────────────────────────────────────

function onScroll(event: Event) {
	const el = event.target as HTMLElement;
	if (props.hasMore === false || props.loadingMore) return;
	if (el.scrollHeight <= el.clientHeight) return;
	if (el.scrollHeight - el.scrollTop - el.clientHeight < 100) emit("load-more");
}

function onRowClick(row: TRow) {
	if (props.selection && canSelect(row)) props.selection.toggle(row.id);
	emit("row-click", row);
}

// Roving focus works across virtualized rows without hijacking nested controls.
const focusedIndex = ref(0);
watch(
	() => props.rows,
	(rows, previous) => {
		const focusedId = previous?.[focusedIndex.value]?.id;
		const nextIndex = rows.findIndex((row) => row.id === focusedId);
		focusedIndex.value = Math.max(0, nextIndex);
		if (nextIndex < 0) rowVirtualizer.value.scrollToIndex(0);
	},
);
async function focusRow(index: number) {
	const next = Math.max(0, Math.min(index, props.rows.length - 1));
	focusedIndex.value = next;
	rowVirtualizer.value.scrollToIndex(next, { align: "auto" });
	await nextTick();
	requestAnimationFrame(() => {
		containerRef.value
			?.querySelector<HTMLElement>(`[data-row-index="${next}"]`)
			?.focus({ preventScroll: true });
	});
}
function onRowKeydown(event: KeyboardEvent, index: number) {
	if (event.target !== event.currentTarget) return;
	const row = table.getRowModel().rows[index]?.original;
	if (!row) return;
	switch (event.key) {
		case "ArrowDown":
			event.preventDefault();
			void focusRow(index + 1);
			break;
		case "ArrowUp":
			event.preventDefault();
			void focusRow(index - 1);
			break;
		case "Home":
			event.preventDefault();
			void focusRow(0);
			break;
		case "End":
			event.preventDefault();
			void focusRow(props.rows.length - 1);
			break;
		case "Enter":
			event.preventDefault();
			openRow(row);
			break;
		case " ":
			if (props.selection && canSelect(row)) {
				event.preventDefault();
				props.selection.toggle(row.id);
			}
			break;
	}
}

// Right-click menu: a single cursor-anchored dropdown reused across rows. It
// shows the row's actions, or the bulk action when the clicked row is part of a
// multi-row selection (mirrors RowActions' bulk-vs-single behavior).
const hasMenu = computed(() => !!props.rowActions || !!props.bulkAction);
const menuOpen = ref(false);
const menuPosition = ref({ x: 0, y: 0 });
const menuRow = ref<TRow | null>(null);

// Whether the open context menu acts on a multi-row selection: the clicked row
// is itself part of a >1 selection. This is about SCOPE — independent of how the
// actions are produced (a `bulkAction` prop, or `rowActions` returning
// selection-aware actions, as the files views do) — so it drives the highlight.
const menuIsMultiSelection = computed(() => {
	const row = menuRow.value;
	const selected = props.selection?.selected.value;
	return !!row && !!selected && selected.has(row.id) && selected.size > 1;
});

// The rows the open menu will affect, so we can highlight them while it's open:
// the whole selection when the clicked row is part of a multi-selection, else
// just the right-clicked row.
const menuAffectedIds = computed<Set<string>>(() => {
	if (!menuOpen.value || !menuRow.value) return new Set();
	if (menuIsMultiSelection.value && props.selection) {
		return props.selection.selected.value;
	}
	return new Set([menuRow.value.id]);
});

const menuActions = computed<RowAction[]>(() => {
	const row = menuRow.value;
	if (!row) return [];
	const selected = props.selection?.selected.value;
	// The `bulkAction` prop path is a separate mechanism from `rowActions`; guard
	// it on the prop being present as before.
	const isBulk = menuIsMultiSelection.value && !!props.bulkAction;
	if (isBulk && props.bulkAction && selected) {
		const bulk = props.bulkAction(selected);
		return [
			{
				key: "bulk",
				label: `${bulk.label} (${bulk.count})`,
				icon: bulk.icon,
				danger: true,
				select: bulk.select,
			},
		];
	}
	return props.rowActions?.(row) ?? [];
});

function onRowContextMenu(event: MouseEvent, row: TRow) {
	if (!hasMenu.value) return;
	event.preventDefault();
	menuRow.value = row;
	menuPosition.value = { x: event.clientX, y: event.clientY };
	// Close first so a right-click on another row re-anchors the dropdown at the
	// new cursor position instead of staying where it first opened.
	menuOpen.value = false;
	void nextTick().then(() => {
		menuOpen.value = true;
	});
}

const [DefineToolbar, ReuseToolbar] = createReusableTemplate<{
	inHeader: boolean;
}>();
</script>

<template>
  <div
    class="flex min-h-0 w-full flex-col text-[13px]"
    :class="[
      !maxHeight && 'h-full',
      variant === 'inset' && 'overflow-hidden rounded-lg border border-border/60',
    ]"
  >
    <!-- The table's controls, defined once: in the app header beside the
         page's title and tabs for a page-wide table, in a row of their own for
         a nested one. -->
    <DefineToolbar v-slot="{ inHeader }">
      <TableToolbar
        :in-header="inHeader"
        :class="!inHeader && 'shrink-0 border-b border-border/60 px-4 py-2'"
        :active-filters="activeFilters + (activeFilterCount ?? 0)"
        @reset="resetFilters"
      >
        <template v-if="$slots['toolbar-search']" #search><slot name="toolbar-search" /></template>
        <template v-if="$slots.toolbar" #default><slot name="toolbar" /></template>
        <template v-if="filterFields.length || $slots['toolbar-filters']" #filters>
          <slot name="toolbar-filters">
            <TableFilter v-for="field in filterFields" :key="field.key" v-bind="filterProps(field)" :model-value="filterValue(field)" @update:model-value="updateFilter(field, $event)" />
          </slot>
        </template>
        <template #actions>
          <TableViewOptions v-model:density="density" :columns="viewColumns" @toggle-column="toggleColumn">
            <template v-if="$slots['display-options']" #default>
              <slot name="display-options" />
            </template>
          </TableViewOptions>
          <slot name="toolbar-actions" />
        </template>
      </TableToolbar>
    </DefineToolbar>
    <HeaderSocket v-if="showToolbar && variant === 'page'" end>
      <ReuseToolbar :in-header="true" />
    </HeaderSocket>
    <ReuseToolbar v-else-if="showToolbar" :in-header="false" />
    <div
      ref="containerRef"
      class="relative min-h-0 w-full flex-1 overflow-auto [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4"
      :class="density === 'compact' && '[&_td]:py-1'"
      :style="maxHeight ? { maxHeight } : undefined"
      @scroll="onScroll"
    >
      <!-- Empty state: rendered instead of the table so it fills and centers in
           the available height. -->
      <div v-if="loading" role="status" class="flex min-h-40 items-center justify-center py-12 text-muted-foreground"><Loader2 :size="22" class="animate-spin" /><span class="sr-only">{{ t("table.loadingMore") }}</span></div>
      <EmptyState
        v-else-if="isEmpty && empty"
        :icon="empty.icon"
        :title="empty.title"
        :description="empty.description"
      >
        <template v-if="$slots['empty-action']" #default>
          <slot name="empty-action" />
        </template>
      </EmptyState>

      <Table
        v-else
        class="table-fixed"
        container-class="overflow-visible"
        :aria-rowcount="hasMore ? -1 : rows.length + 1"
        :style="{ minWidth: `${minTableWidth}px` }"
      >
        <TableHeader
        :ref="measureHeader"
          class="sticky top-0 z-10 bg-background shadow-[inset_0_-1px_0_0_var(--border)] [&_tr]:border-b-0"
        >
          <TableRow
            v-for="headerGroup in table.getHeaderGroups()"
            :key="headerGroup.id"
          >
            <TableHead
              v-for="header in headerGroup.headers"
              :key="header.id"
              class="relative h-9 text-muted-foreground"
              :class="columnDescriptor(header.column.id)?.width?.startsWith('w-') ? columnDescriptor(header.column.id)?.width : undefined"
              :style="columnStyle(header.column.id)"
              :aria-sort="columnDescriptor(header.column.id)?.sortable ? (sort?.key === header.column.id ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none') : undefined"
            >
              <button v-if="columnDescriptor(header.column.id)?.sortable" type="button" class="inline-flex max-w-full items-center gap-1.5 pr-3 text-left hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring" @click="toggleSort(header.column.id)">
                <FlexRender :render="header.column.columnDef.header" :props="header.getContext()" />
                <component :is="sort?.key === header.column.id ? (sort.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown" :size="13" class="shrink-0 text-muted-foreground" />
              </button>
              <FlexRender v-else-if="!header.isPlaceholder" :render="header.column.columnDef.header" :props="header.getContext()" />
              <button v-if="columnDescriptor(header.column.id)?.resizable !== false && columnDescriptor(header.column.id)" type="button" role="separator" aria-orientation="vertical" :aria-label="t('table.resize', { column: columnDescriptor(header.column.id)?.header ?? header.column.id })" :aria-valuemin="columnDescriptor(header.column.id)?.minWidth ?? 80" :aria-valuemax="columnDescriptor(header.column.id)?.maxWidth ?? 1200" :aria-valuenow="columnWidths[header.column.id] ?? (Number.parseInt(columnDescriptor(header.column.id)?.width ?? '', 10) || 200)" class="absolute right-0 top-0 h-full w-2 cursor-col-resize touch-none border-r border-transparent hover:border-primary focus-visible:border-primary focus-visible:outline-none" @pointerdown="startResize($event, header.column.id)" @pointermove="moveResize" @pointerup="resize = null" @pointercancel="resize = null" @lostpointercapture="resize = null" @dblclick.stop="resetColumnWidth(header.column.id)" @click.stop @keydown="keyboardResize($event, header.column.id)" />
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          <template v-if="table.getRowModel().rows.length > 0">
            <tr
              v-if="paddingTop > 0"
              :style="{ height: `${paddingTop}px` }"
              aria-hidden="true"
            />

            <TableRow
              v-for="virtualRow in virtualRows"
              :key="String(virtualRow.key)"
              :data-row-index="virtualRow.index"
              :data-index="virtualRow.index"
              :ref="measureRow"
              :aria-rowindex="virtualRow.index + 2"
              :aria-selected="selection ? selection.selected.value.has(table.getRowModel().rows[virtualRow.index]!.original.id) : undefined"
              :data-state="selection?.selected.value.has(table.getRowModel().rows[virtualRow.index]!.original.id) ? 'selected' : undefined"
              :tabindex="virtualRow.index === tabStopIndex ? 0 : -1"
              @focus="focusedIndex = virtualRow.index"
              @keydown="onRowKeydown($event, virtualRow.index)"
              :style="{ height: `${effectiveRowHeight}px` }"
              class="group cursor-pointer border-border/60 transition-colors focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              :class="
                menuAffectedIds.has(
                  table.getRowModel().rows[virtualRow.index]!.original.id,
                ) && 'bg-muted'
              "
              @click="
                onRowClick(table.getRowModel().rows[virtualRow.index]!.original)
              "
              @dblclick="openRow(table.getRowModel().rows[virtualRow.index]!.original)"
              @contextmenu="
                onRowContextMenu(
                  $event,
                  table.getRowModel().rows[virtualRow.index]!.original,
                )
              "
            >
              <TableCell
                v-for="cell in table.getRowModel().rows[virtualRow.index]!.getVisibleCells()"
                :key="cell.id"
              >
                <FlexRender
                  :render="cell.column.columnDef.cell"
                  :props="cell.getContext()"
                />
              </TableCell>
            </TableRow>

            <tr
              v-if="paddingBottom > 0"
              aria-hidden="true"
              :style="{ height: `${paddingBottom}px` }"
            />
          </template>
        </TableBody>
      </Table>
      <div v-if="loadingMore" role="status" class="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground">
        <Loader2 :size="14" class="animate-spin" />
        {{ t("table.loadingMore") }}
      </div>
    </div>

    <!-- Nothing to count while the table is empty (its empty state says so). -->
    <div v-if="showFooter && rows.length > 0" class="flex h-9 shrink-0 items-center justify-between gap-3 border-t border-border/60 px-4 text-xs tabular-nums text-muted-foreground">
      <slot name="footer" :loaded="rows.length" :selected="selectedCount">
        <span>{{ t("table.loaded", { count: rows.length }) }}</span>
        <Button v-if="selectedCount" variant="ghost" size="sm" class="h-7 text-xs" @click="clearSelection">{{ t("table.clearSelection", { count: selectedCount }) }}</Button>
      </slot>
    </div>
  </div>
  <Sheet v-if="$slots['row-details']" v-model:open="detailOpen">
    <SheetContent @close-auto-focus.prevent="restoreDetailFocus" class="flex flex-col sm:max-w-xl" @keydown.alt.up.prevent="moveDetail(-1)" @keydown.alt.down.prevent="moveDetail(1)">
      <SheetHeader>
        <SheetTitle>{{ activeRow && detailsTitle ? detailsTitle(activeRow) : t("table.details.title") }}</SheetTitle>
        <SheetDescription>{{ t("table.details.description") }}</SheetDescription>
      </SheetHeader>
      <div class="flex items-center gap-2 px-4">
        <Button variant="outline" size="icon" :disabled="activeRowIndex <= 0" :aria-label="t('table.details.previous')" @click="moveDetail(-1)"><ArrowUp :size="14" /></Button>
        <Button variant="outline" size="icon" :disabled="activeRowIndex >= rows.length - 1" :aria-label="t('table.details.next')" @click="moveDetail(1)"><ArrowDown :size="14" /></Button>
      </div>
      <div v-if="activeRow" class="min-h-0 flex-1 overflow-auto px-4 pb-4"><slot name="row-details" :row="activeRow" :close="() => { activeRowId = null; }" /></div>
    </SheetContent>
  </Sheet>

  <!-- Right-click menu: a dropdown anchored to an invisible element placed at
       the cursor, opened programmatically from the row's contextmenu event. -->
  <DropdownMenu v-if="hasMenu" v-model:open="menuOpen">
    <DropdownMenuTrigger as-child>
      <div
        class="pointer-events-none fixed size-0"
        :style="{ left: `${menuPosition.x}px`, top: `${menuPosition.y}px` }"
      />
    </DropdownMenuTrigger>
    <DropdownMenuContent v-if="menuActions.length" align="start">
      <RowActionItems :actions="menuActions" variant="dropdown" />
    </DropdownMenuContent>
  </DropdownMenu>
</template>
