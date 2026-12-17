<script setup lang="ts">
import {
	ChevronRight,
	Plus,
	ScanSearch,
	Search,
	TriangleAlert,
	X,
} from "@lucide/vue";
import { useVirtualizer } from "@tanstack/vue-virtual";
import { useScroll } from "@vueuse/core";
import type { StudioDetectionPhase } from "#console/composables/studio/useStudioDetection";
import type {
	RedactionOutput,
	StudioRedactPhase,
} from "#console/composables/studio/useStudioRedaction";
import type { EntityCluster } from "#console/composables/studio/useEntities";
import {
	type ListGroup,
	nextOccurrence,
	pageOf,
	toggleIn,
	useAuditList,
} from "#console/composables/studio/useAuditList";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import type {
	StudioCategorizedGroup,
	StudioEntityView,
} from "#console/composables/studio/useStudioEntities";
import AuditFilterBar from "./AuditFilterBar.vue";
import AuditGroupHeader from "./AuditGroupHeader.vue";
import AuditRowActions from "./AuditRowActions.vue";
import RedactionFooter from "./RedactionFooter.vue";
import { ConfidenceDots } from "#console/components/pages/studio/entities";
import { EmptyState, LoadingState } from "#console/components/shared";
import { Button } from "#console/components/ui/button";
import { Checkbox } from "#console/components/ui/checkbox";

/**
 * The inspector audit list: a leading checkbox per row (checked = will be
 * redacted, the default), a subtle confidence, hover-revealed reveal/details
 * actions, and identical values collapsed into one row with an expandable
 * occurrence count.
 *
 * A document can carry thousands of findings, so the list is virtual: it's
 * flattened into rows and only those in view are rendered. A filter bar narrows
 * it and chooses its grouping (see `useAuditList`), and a repeated value on a
 * paginated document expands into its pages rather than a row per occurrence.
 *
 * Beyond the review table it also carries the reviewer's own function: a band for
 * entities added by hand, and the redaction footer (apply + download).
 */
const { t } = useI18n();

const props = defineProps<{
	/** The active file's id, or null when nothing is open. */
	fileId: string | null;
	/** Detection lifecycle phase, driving which state the list shows. */
	phase: StudioDetectionPhase;
	/** Entities grouped into category → label → clusters. */
	categorizedGroups: StudioCategorizedGroup[];
	/** Total entity count. */
	count: number;
	/** Failure message shown when the detection failed. */
	errorMessage?: string;
	/** Entity currently focused (from a highlight click), for row highlighting. */
	activeEntityId?: string | null;
	/** Whether the open CSV treats row 0 as a header (affects tabular labels). */
	withHeaders?: boolean;
	/** Redaction lifecycle for the complete detection. */
	redactPhase?: StudioRedactPhase;
	/** Whether redaction can be applied right now (complete, not in flight). */
	canRedact?: boolean;
	/** Failure message shown when redaction failed. */
	redactError?: string;
	/** The redacted output produced by redaction, once done. */
	output?: RedactionOutput | null;
	/** Ids of entities the reviewer kept (suppressed), for rendering state. */
	suppressed?: Set<string>;
	/** Entities the reviewer added (text spans or image boxes), for the "added" band. */
	added?: StudioEntityView[];
	/** How many entities the redaction will actually redact (total minus kept). */
	effectiveRedactCount?: number;
	/** The pages on screen, for a paginated document; null for one without. */
	visiblePages?: number[] | null;
}>();

const emit = defineEmits<{
	/** A row was clicked — focus its span in the document. */
	"focus-entity": [id: string];
	/** Open the full audit trail for an entity. */
	"view-details": [entity: StudioEntityView];
	/** Apply redaction to the complete detection. */
	redact: [];
	/** Download the redacted output file. */
	"download-output": [];
	/** Export the redacted output file to a file-service connection. */
	"export-output": [];
	/** Keep/redact toggle for one entity (suppress). */
	"toggle-suppress": [id: string];
	/** Remove a reviewer-added entity by its id. */
	"remove-added": [id: string];
}>();

const { labelName } = useLabels();

// The keep/redact decision model + duplicate-expand state for the audit list.
const {
	willRedact,
	setRedact,
	clusterAllRedact,
	clusterChecked,
	toggleCluster,
	categoryChecked,
	toggleCategory,
	isExpanded,
	toggleExpand,
} = useAuditRedaction(
	() => props.suppressed,
	(id) => emit("toggle-suppress", id),
);

/**
 * Label a tabular entity's cell. With headers on, use the column name (when the
 * recognizer supplied one) and count data rows from 1; with headers off, there
 * is no header, so show the column number and count every row including row 0.
 */
function cellLabel(cell: NonNullable<TextEntityView["cell"]>): string {
	const n = cell.column + 1;
	const column =
		props.withHeaders && cell.columnName
			? t("studio.audit.colNamed", { n, name: cell.columnName })
			: t("studio.audit.colN", { n });
	const row = props.withHeaders ? cell.row : cell.row + 1;
	return t("studio.audit.cell", { column, row });
}

/**
 * The value a finding shows. Text/tabular carry their matched value; an audio
 * span shows its timecodes; an image region has no text value, so it names itself.
 */
function findingValue(entity: StudioEntityView): string {
	if (entity.text) return entity.text;
	if (entity.modality === "audio") {
		return t("studio.audit.timeSpan", {
			start: formatTimecode(entity.span.start),
			end: formatTimecode(entity.span.end),
		});
	}
	if (entity.modality === "image") return t("studio.audit.imageRegion");
	return "";
}

/**
 * A short location descriptor for an entity, by modality: a tabular cell, a PDF
 * page, a text byte range, an audio time span, or empty for an image entity (its
 * box has no compact text form). A PDF entity's offsets are into a page's text,
 * which the reviewer never sees, so it's located by its page. One in another
 * part of the document is located by that part's path.
 */
function locationLabel(entity: StudioEntityView): string {
	if (entity.part) return entity.part.join(" › ");
	if (entity.modality === "image") return "";
	if (entity.modality === "audio") {
		return t("studio.audit.timeSpan", {
			start: formatTimecode(entity.span.start),
			end: formatTimecode(entity.span.end),
		});
	}
	if (entity.cell) return cellLabel(entity.cell);
	if (entity.page != null) return t("studio.audit.page", { page: entity.page });
	return t("studio.audit.bytes", { start: entity.start, end: entity.end });
}

// Whether a finding's mark can be revealed in the preview (see `Reveal`); a
// cluster's is its lead's.
const isLocatable = (e: StudioEntityView) => e.reveal === "mark";
const clusterLocatable = (cluster: EntityCluster<StudioEntityView>) =>
	isLocatable(cluster.lead);

// A finding on its page with no mark: text the page never shows (a quiet tag).
const isHidden = (e: StudioEntityView) => e.reveal === "page";
// A finding meant to be on the page whose mark can't be placed (its geometry is
// unusable): its row warns.
const isUnplaceable = (e: StudioEntityView) =>
	e.placement === "page" && e.reveal === "none";

/**
 * A finding's quiet tag when it isn't plainly on the page: the kind of content
 * it's in, else the kind of part it's in, else no position at all. The title
 * names the part, or explains text the page never shows.
 */
function contentTag(
	entity: StudioEntityView,
): { label: string; title?: string } | undefined {
	const title =
		entity.part?.join(" › ") ??
		(isHidden(entity) ? t("studio.audit.hiddenHint") : undefined);
	if (entity.kind && entity.kind !== "body")
		return { label: t(`common.contentKind.${entity.kind}`), title };
	if (entity.part)
		return { label: t(`studio.audit.part.${entity.modality}`), title };
	if (entity.placement === "hidden" && entity.reveal === "none")
		return { label: t("studio.audit.metadata") };
	return undefined;
}

// What the list shows: its filters and its grouping.
const list = useAuditList({
	categorizedGroups: () => props.categorizedGroups,
	added: () => props.added,
	visiblePages: () => props.visiblePages,
	fileId: () => props.fileId,
	findingValue,
});
const { groupingByPage, shownGroups, shownAdded, clearFilters } = list;

/** A page of a repeated value: the page and the occurrences on it. */
interface PageOccurrences {
	page: number;
	items: StudioEntityView[];
}

/**
 * A cluster's occurrences by page, in page order, or null when any occurrence
 * has no page (the document isn't paginated), so it lists them one per row.
 */
function byPage(
	cluster: EntityCluster<StudioEntityView>,
): PageOccurrences[] | null {
	const pages = new Map<number, StudioEntityView[]>();
	for (const item of cluster.items) {
		const page = pageOf(item);
		if (page == null) return null;
		const onPage = pages.get(page);
		if (onPage) onPage.push(item);
		else pages.set(page, [item]);
	}
	return [...pages]
		.sort((a, b) => a[0] - b[0])
		.map(([page, items]) => ({ page, items }));
}

const pageActive = (page: PageOccurrences) =>
	page.items.some((e) => e.id === props.activeEntityId);
const pageLocatable = (page: PageOccurrences) => page.items.some(isLocatable);
const pageHidden = (page: PageOccurrences) => page.items.every(isHidden);

/** A page's checkbox: checked when every occurrence there is redacted, mixed
 *  when only some are. */
function pageChecked(page: PageOccurrences): boolean | "indeterminate" {
	const redacting = page.items.filter((e) => willRedact(e.id)).length;
	if (redacting === page.items.length) return true;
	return redacting === 0 ? false : "indeterminate";
}

/** Redact every occurrence on a page, or keep them all when all are redacted. */
function togglePage(page: PageOccurrences) {
	setRedact(page.items, pageChecked(page) !== true);
}

/** The expand key of a cluster's page, beside the clusters' own. */
const pageKey = (
	cluster: EntityCluster<StudioEntityView>,
	page: PageOccurrences,
) => JSON.stringify([cluster.key, page.page]);

/** Reveal the next of `items` that can be revealed (see `nextOccurrence`). */
function revealNext(items: StudioEntityView[]) {
	const id = nextOccurrence(items, props.activeEntityId, 1);
	if (id) emit("focus-entity", id);
}

/**
 * Open a value's row: reveal its occurrence, or for text the page never shows
 * (nothing to reveal), focus it so the preview turns to its page.
 */
function openCluster(cluster: EntityCluster<StudioEntityView>) {
	if (clusterLocatable(cluster)) revealNext(cluster.items);
	else if (isHidden(cluster.lead) && cluster.lead.id !== props.activeEntityId)
		emit("focus-entity", cluster.lead.id);
}

/** Whether a finding's row opens anything: the finding, or for text the page
 *  never shows, its page. */
const opens = (e: StudioEntityView) => isLocatable(e) || isHidden(e);
const clusterOpens = (cluster: EntityCluster<StudioEntityView>) =>
	opens(cluster.lead);

// Labels the reviewer folded away; every label starts open.
const collapsedLabels = ref<Set<string>>(new Set());
const toggleLabel = (key: string) => toggleIn(collapsedLabels, key);

// A collapsed cluster reads as active when any of its occurrences is focused.
function clusterActiveClass(cluster: EntityCluster<StudioEntityView>): string {
	return cluster.items.some((e) => e.id === props.activeEntityId)
		? "bg-muted"
		: "hover:bg-muted/40";
}

/** One line of the list, as rendered: every kind has a fixed height. */
type AuditRow =
	| { kind: "added-header"; key: string }
	| { kind: "added"; key: string; item: StudioEntityView }
	| { kind: "label"; key: string; group: ListGroup }
	| {
			kind: "cluster";
			key: string;
			cluster: EntityCluster<StudioEntityView>;
			/** Its quiet tag, when its lead isn't plainly on the page. */
			tag?: { label: string; title?: string };
	  }
	| {
			kind: "page";
			key: string;
			cluster: EntityCluster<StudioEntityView>;
			page: PageOccurrences;
	  }
	| {
			kind: "occurrence";
			key: string;
			item: StudioEntityView;
			/** Its place among its value's occurrences on one page (1-based),
			 *  when it's listed by that rather than by its own location. */
			ordinal?: number;
			/** Whether it's listed under a page row, a level deeper. */
			underPage?: boolean;
	  };

/** Row heights (px): headers take 32, entries 28. */
const HEADER_HEIGHT = 32;
const ENTRY_HEIGHT = 28;
/** Space above the first row and below the last (px). */
const LIST_PADDING = 4;

/** A row's height (px): headers are taller than entries. */
function rowHeight(row: AuditRow): number {
	return row.kind === "label" || row.kind === "added-header"
		? HEADER_HEIGHT
		: ENTRY_HEIGHT;
}

/**
 * The list as rows: the reviewer's own additions under their header, then each
 * group's header followed, unless it's collapsed, by its clusters, each with
 * its occurrences when expanded. Under a label on a paginated document they're
 * a row per page, each expanding into that page's occurrences; under a page
 * they're that page's occurrences; otherwise a row each.
 */
const rows = computed<AuditRow[]>(() => {
	const out: AuditRow[] = [];
	if (shownAdded.value?.length) {
		out.push({ kind: "added-header", key: "added" });
		for (const item of shownAdded.value)
			out.push({ kind: "added", key: `added:${item.id}`, item });
	}
	// A value's occurrences, numbered when they're listed on one page rather
	// than by their own location.
	const pushOccurrences = (
		items: StudioEntityView[],
		numbered: boolean,
		underPage = false,
	) =>
		items.forEach((item, index) => {
			out.push({
				kind: "occurrence",
				key: `occurrence:${item.id}`,
				item,
				...(numbered ? { ordinal: index + 1 } : {}),
				...(underPage ? { underPage } : {}),
			});
		});
	for (const group of shownGroups.value) {
		out.push({ kind: "label", key: `label:${group.key}`, group });
		if (collapsedLabels.value.has(group.key)) continue;
		for (const cluster of group.clusters) {
			const tag = contentTag(cluster.lead);
			out.push({
				kind: "cluster",
				key: `cluster:${group.key}:${cluster.key}`,
				cluster,
				...(tag ? { tag } : {}),
			});
			if (!isExpanded(cluster.key)) continue;
			// Under a page, or all on one page: a page row would only repeat it.
			const pages = groupingByPage.value ? null : byPage(cluster);
			if (groupingByPage.value || pages?.length === 1) {
				pushOccurrences(cluster.items, true);
				continue;
			}
			if (!pages) {
				pushOccurrences(cluster.items, false);
				continue;
			}
			for (const page of pages) {
				out.push({
					kind: "page",
					key: `page:${group.key}:${cluster.key}:${page.page}`,
					cluster,
					page,
				});
				if (page.items.length > 1 && isExpanded(pageKey(cluster, page)))
					pushOccurrences(page.items, true, true);
			}
		}
	}
	return out;
});

const scrollEl = ref<HTMLElement | null>(null);
const virtualizer = useVirtualizer(
	computed(() => {
		const list = rows.value;
		return {
			count: list.length,
			getScrollElement: () => scrollEl.value,
			getItemKey: (index: number) => list[index]?.key ?? index,
			estimateSize: (index: number) => {
				const row = list[index];
				return row ? rowHeight(row) : ENTRY_HEIGHT;
			},
			paddingStart: LIST_PADDING,
			paddingEnd: LIST_PADDING,
			overscan: 10,
		};
	}),
);
const visibleRows = computed(() =>
	virtualizer.value.getVirtualItems().flatMap((virtual) => {
		const row = rows.value[virtual.index];
		return row ? [{ virtual, row }] : [];
	}),
);

/** The findings a row stands for; none for a header. */
function rowEntities(row: AuditRow): StudioEntityView[] {
	switch (row.kind) {
		case "added":
		case "occurrence":
			return [row.item];
		case "page":
			return row.page.items;
		case "cluster":
			return row.cluster.items;
		default:
			return [];
	}
}

/**
 * The row standing for an entity, the most specific one shown: its own (an
 * addition, or an expanded occurrence), else its page's, else its cluster's.
 */
function rowIndexOf(id: string): number {
	let best = -1;
	let bestSize = Number.POSITIVE_INFINITY;
	rows.value.forEach((row, index) => {
		const entities = rowEntities(row);
		if (entities.length < bestSize && entities.some((e) => e.id === id)) {
			best = index;
			bestSize = entities.length;
		}
	});
	return best;
}

// How far the list is scrolled, on every scroll event: the virtualizer only
// reports its offset when the rows in view change, too late for a pinned
// header to follow the scroll.
const { y: scrollTop } = useScroll(scrollEl);

/** The group headers' row indexes, in list order, and where each starts. */
const headerRows = computed(() =>
	rows.value.flatMap((row, index) => (row.kind === "label" ? [index] : [])),
);
const headerStarts = computed(() => {
	const measured = virtualizer.value.measurementsCache;
	return headerRows.value.map((index) => measured[index]?.start ?? 0);
});

/** Which header is pinned: the last whose row has scrolled past the top. */
const stickyIndex = computed(() =>
	headerStarts.value.findLastIndex((start) => start < scrollTop.value),
);

/**
 * The group header pinned to the top of the list: the group whose header row
 * has scrolled past the top while its rows haven't. It pins exactly where its
 * row left the top, and the next group's header pushes it up and out as it
 * arrives (`stickyPush`, ≤ 0), so the two hand over with nothing jumping. Both
 * change only at those hand-overs, so scrolling within a group re-renders
 * nothing.
 */
const stickyGroup = computed(() => {
	const row = rows.value[headerRows.value[stickyIndex.value] ?? -1];
	return row?.kind === "label" ? row.group : null;
});
const stickyPush = computed(() => {
	const next = headerStarts.value[stickyIndex.value + 1];
	return next === undefined
		? 0
		: Math.min(0, next - scrollTop.value - HEADER_HEIGHT);
});

// The row the keyboard is on. Several rows can stand for the focused finding
// (its cluster, page and occurrence), so the keyboard keeps its own place.
const cursor = ref<number | null>(null);

/** The keyboard's row while it still holds the focused finding, else the
 *  focused finding's own row. */
function currentRow(): number {
	const id = props.activeEntityId;
	if (!id) return -1;
	const row = cursor.value == null ? undefined : rows.value[cursor.value];
	if (row && rowEntities(row).some((e) => e.id === id))
		return cursor.value ?? -1;
	return rowIndexOf(id);
}

/** Move the keyboard to the next (1) or previous (-1) row of findings, and
 *  reveal its first one. */
function step(direction: 1 | -1) {
	const list = rows.value;
	let index = currentRow();
	if (index < 0) index = direction > 0 ? -1 : list.length;
	for (
		index += direction;
		index >= 0 && index < list.length;
		index += direction
	) {
		const row = list[index];
		if (!row) continue;
		const entities = rowEntities(row);
		const target = entities.find(isLocatable) ?? entities[0];
		if (!target) continue;
		cursor.value = index;
		// Focusing the finding already focused would clear it instead.
		if (target.id !== props.activeEntityId) emit("focus-entity", target.id);
		virtualizer.value.scrollToIndex(index, { align: "auto" });
		return;
	}
}

/** Redact or keep what the keyboard's row stands for. */
function toggleCurrent() {
	const row = rows.value[currentRow()];
	if (!row) return;
	if (row.kind === "cluster") toggleCluster(row.cluster);
	else if (row.kind === "page") togglePage(row.page);
	else if (row.kind === "occurrence")
		setRedact([row.item], !willRedact(row.item.id));
}

/** Open the trail of the keyboard's row, when it stands for one finding; a
 *  repeated value's trails are on its occurrences. */
function detailsOfCurrent() {
	const row = rows.value[currentRow()];
	const entities = row ? rowEntities(row) : [];
	const [entity] = entities;
	if (entity && entities.length === 1) emit("view-details", entity);
}

// Review from the keyboard: J and K move through the findings, X redacts or
// keeps, I opens the trail. Not while a dialog is open over the list (a
// finding's detail card is a popover beside it, not over it), or before there
// are findings; text fields keep their keys.
const reviewing = (handler: () => void) => () => {
	if (
		props.phase !== "complete" ||
		document.querySelector('[role="dialog"]:not([data-slot="popover-content"])')
	)
		return;
	handler();
};
defineShortcuts({
	j: reviewing(() => step(1)),
	k: reviewing(() => step(-1)),
	x: reviewing(toggleCurrent),
	i: reviewing(detailsOfCurrent),
});

/** The row the keyboard is on, while it's on the focused finding's. */
const keyboardRow = computed(() => {
	const id = props.activeEntityId;
	const row = cursor.value == null ? undefined : rows.value[cursor.value];
	return id && row && rowEntities(row).some((e) => e.id === id)
		? cursor.value
		: null;
});

// Bring the focused entity's row into view when it's focused from the document,
// where its row may be thousands of rows away; a row already in view stays put.
watch(
	() => props.activeEntityId,
	(id) => {
		if (!id) return;
		const index = rowIndexOf(id);
		if (index >= 0) virtualizer.value.scrollToIndex(index, { align: "auto" });
	},
);
</script>

<template>
  <!-- `data-entity-controls`: the list moves the focused finding, so the
       detail card stays open through a click here. -->
  <div class="flex h-full min-h-0 flex-col" data-entity-controls>
    <!-- Filter bar: a search, then the grouping and the filters. -->
    <AuditFilterBar
      v-if="phase === 'complete' && (count > 0 || added?.length)"
      :list="list"
    />

    <!-- Body -->
    <div ref="scrollEl" class="min-h-0 flex-1 overflow-y-auto">
      <!-- Error -->
      <div
        v-if="phase === 'failed'"
        class="m-3 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3"
      >
        <TriangleAlert :size="16" class="mt-0.5 shrink-0 text-destructive" />
        <p class="text-xs text-destructive">{{ errorMessage }}</p>
      </div>

      <!-- Restoring a previous detection -->
      <LoadingState v-else-if="phase === 'restoring'" compact />

      <!-- Idle / no file -->
      <EmptyState
        v-else-if="phase === 'idle'"
        compact
        class="h-full"
        :icon="ScanSearch"
        :title="fileId ? t('studio.audit.idleTitle') : t('studio.audit.noFile')"
        :description="
          fileId ? t('studio.audit.idleHint') : t('studio.audit.noFileHint')
        "
      />

      <!-- Empty (complete, nothing detected and nothing added) -->
      <EmptyState
        v-else-if="phase === 'complete' && count === 0 && !added?.length"
        compact
        class="h-full"
        :icon="ScanSearch"
        :title="t('studio.audit.emptyTitle')"
        :description="t('studio.audit.emptyHint')"
      />

      <!-- Nothing matches the filters. -->
      <EmptyState
        v-else-if="phase === 'complete' && !rows.length"
        compact
        class="h-full"
        :icon="Search"
        :title="t('studio.audit.filter.emptyTitle')"
        :description="t('studio.audit.filter.emptyHint')"
      >
        <Button variant="outline" size="sm" @click="clearFilters">
          {{ t("studio.audit.filter.clearAll") }}
        </Button>
      </EmptyState>

      <!-- The entities the reviewer added by selecting text, then one
           collapsible group per label, expanded by default. Only the rows in
           view are rendered, each placed at its offset in the full list. -->
      <div
        v-else-if="phase === 'complete'"
        class="relative"
        :style="{ height: `${virtualizer.getTotalSize()}px` }"
      >
        <!-- The header of the group at the top, pinned once its own row has
             scrolled past. -->
        <div v-if="stickyGroup" class="sticky top-0 z-10 h-0">
          <div
            class="bg-background px-1 py-px"
            :style="{
              height: `${HEADER_HEIGHT}px`,
              transform: `translateY(${stickyPush}px)`,
            }"
          >
            <AuditGroupHeader
              class="h-full"
              :name="stickyGroup.name"
              :count="stickyGroup.count"
              :category="stickyGroup.category"
              :checked="categoryChecked(stickyGroup.section)"
              :collapsed="collapsedLabels.has(stickyGroup.key)"
              @toggle-fold="toggleLabel(stickyGroup.key)"
              @toggle-redact="toggleCategory(stickyGroup.section)"
            />
          </div>
        </div>
        <div
          v-for="{ virtual, row } in visibleRows"
          :key="row.key"
          class="absolute inset-x-0 top-0 rounded-md px-1 py-px"
          :class="
            virtual.index === keyboardRow ? 'ring-1 ring-ring/50 ring-inset' : ''
          "
          :style="{
            height: `${virtual.size}px`,
            transform: `translateY(${virtual.start}px)`,
          }"
        >
          <!-- Added by the reviewer — mirrors a label header so it reads as one
               of the tiers, with a "+" marker instead of a category dot. -->
          <div
            v-if="row.kind === 'added-header'"
            class="flex h-full items-center gap-2 px-2 text-[13px]"
          >
            <Plus :size="13" class="shrink-0 text-emerald-600 dark:text-emerald-500" />
            <span class="font-medium text-foreground">{{ t("studio.audit.addedByYou") }}</span>
            <span class="text-muted-foreground tabular-nums">{{ shownAdded?.length }}</span>
          </div>

          <div
            v-else-if="row.kind === 'added'"
            class="group/row flex h-full cursor-pointer items-center gap-2 rounded-md pr-2 pl-8"
            :class="
              activeEntityId === row.item.id ? 'bg-muted' : 'hover:bg-muted/40'
            "
            @click="emit('focus-entity', row.item.id)"
          >
            <button
              type="button"
              class="min-w-0 flex-1 self-stretch truncate text-left text-[13px] text-foreground"
            >
              {{ findingValue(row.item) }}
              <span class="ml-1 text-xs text-muted-foreground">
                {{ labelName(row.item.label) }}
              </span>
            </button>
            <button
              type="button"
              class="shrink-0 rounded p-1 text-muted-foreground opacity-0 hover:bg-muted-foreground/10 hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100"
              :title="t('studio.audit.removeAdded')"
              :aria-label="t('studio.audit.removeAdded')"
              @click.stop="emit('remove-added', row.item.id)"
            >
              <X :size="13" />
            </button>
          </div>

          <!-- One header per group (a label, or a page): a bulk redact/keep
               checkbox, the label's category dot, the name and count, folding
               its rows away. -->
          <AuditGroupHeader
            v-else-if="row.kind === 'label'"
            class="h-full"
            :name="row.group.name"
            :count="row.group.count"
            :category="row.group.category"
            :checked="categoryChecked(row.group.section)"
            :collapsed="collapsedLabels.has(row.group.key)"
            @toggle-fold="toggleLabel(row.group.key)"
            @toggle-redact="toggleCategory(row.group.section)"
          />

          <!-- Cluster row: the value, hover actions, then the confidence or ×N.
               Its label's checkbox redacts or keeps them all; a row's own
               checkbox redacts or keeps this value. A click anywhere on the row
               reveals it; its value is a button so the keyboard can too, and
               that click reaches the row. The controls inside stop theirs. -->
          <div
            v-else-if="row.kind === 'cluster'"
            class="group/row flex h-full items-center gap-2 rounded-md pr-2 pl-6"
            :class="[
              clusterActiveClass(row.cluster),
              clusterAllRedact(row.cluster) ? '' : 'opacity-60',
              clusterOpens(row.cluster) ? 'cursor-pointer' : '',
            ]"
            @click="openCluster(row.cluster)"
          >
            <Checkbox
              :model-value="clusterChecked(row.cluster)"
              :aria-label="
                clusterAllRedact(row.cluster)
                  ? t('studio.audit.keep')
                  : t('studio.audit.redactThis')
              "
              @click.stop
              @update:model-value="toggleCluster(row.cluster)"
            />
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-1.5 self-stretch text-left text-[13px] text-foreground"
              :class="clusterOpens(row.cluster) ? '' : 'cursor-default'"
              :disabled="!clusterOpens(row.cluster)"
            >
              <!-- Under a page, the label goes with the value. -->
              <span
                v-if="groupingByPage"
                class="category-dot size-1.5! shrink-0"
                :data-category="row.cluster.lead.category ?? undefined"
                :title="labelName(row.cluster.lead.label)"
                aria-hidden="true"
              />
              <span
                class="truncate"
                :class="clusterAllRedact(row.cluster) ? '' : 'line-through'"
              >
                {{ findingValue(row.cluster.lead) || locationLabel(row.cluster.lead) }}
              </span>
              <span
                v-if="groupingByPage"
                class="shrink-0 truncate text-xs text-muted-foreground"
              >
                {{ labelName(row.cluster.lead.label) }}
              </span>
              <!-- Not plainly on the page: where it is, as a quiet tag. -->
              <span
                v-if="row.tag"
                class="shrink-0 rounded bg-muted-foreground/15 px-1 text-[11px] text-muted-foreground"
                :title="row.tag.title"
              >
                {{ row.tag.label }}
              </span>
            </button>

            <AuditRowActions
              :items="row.cluster.items"
              :active-entity-id="activeEntityId"
              hover="row"
              @details="emit('view-details', $event)"
              @focus="emit('focus-entity', $event)"
            />

            <!-- Location unavailable (invalid geometry): a persistent warning
                 explaining why the row can't be revealed. -->
            <TriangleAlert
              v-if="isUnplaceable(row.cluster.lead)"
              :size="13"
              class="shrink-0 text-amber-600 dark:text-amber-500"
              :aria-label="t('studio.audit.locationUnavailable')"
              :title="t('studio.audit.locationUnavailableHint')"
            />

            <button
              v-if="row.cluster.items.length > 1"
              type="button"
              class="flex shrink-0 items-center gap-0.5 rounded px-1 text-xs tabular-nums text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
              :aria-expanded="isExpanded(row.cluster.key)"
              :aria-label="t('studio.audit.occurrences', { n: row.cluster.items.length })"
              @click.stop="toggleExpand(row.cluster.key)"
            >
              <ChevronRight
                :size="11"
                class="transition-transform"
                :class="isExpanded(row.cluster.key) ? 'rotate-90' : ''"
              />
              ×{{ row.cluster.items.length }}
            </button>
            <ConfidenceDots
              v-else
              class="mx-1"
              :value="row.cluster.lead.confidence"
            />
          </div>

          <!-- A page of an expanded value on a paginated document: its
               occurrences there redact or keep together, and a click reveals
               the first, then the next on each click after. -->
          <div
            v-else-if="row.kind === 'page'"
            class="group/occ flex h-full items-center gap-2 rounded-md pr-2 pl-12"
            :class="[
              pageActive(row.page) ? 'bg-muted' : '',
              pageChecked(row.page) === false ? 'opacity-60' : '',
              pageLocatable(row.page) ? 'cursor-pointer' : '',
            ]"
            @click="revealNext(row.page.items)"
          >
            <Checkbox
              :model-value="pageChecked(row.page)"
              :aria-label="
                pageChecked(row.page) === true
                  ? t('studio.audit.keep')
                  : t('studio.audit.redactThis')
              "
              @click.stop
              @update:model-value="togglePage(row.page)"
            />
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-1.5 self-stretch text-left text-xs text-muted-foreground"
              :class="pageLocatable(row.page) ? '' : 'cursor-default'"
              :disabled="!pageLocatable(row.page)"
            >
              <span
                class="truncate"
                :class="pageChecked(row.page) === false ? 'line-through' : ''"
              >
                {{ t("studio.audit.page", { page: row.page.page }) }}
              </span>
              <span
                v-if="pageHidden(row.page)"
                class="shrink-0 rounded bg-muted-foreground/15 px-1 text-[11px] text-muted-foreground"
                :title="t('studio.audit.hiddenHint')"
              >
                {{ t("common.contentKind.undisplayed") }}
              </span>
            </button>
            <AuditRowActions
              :items="row.page.items"
              :active-entity-id="activeEntityId"
              hover="occ"
              @details="emit('view-details', $event)"
              @focus="emit('focus-entity', $event)"
            />
            <ConfidenceDots
              v-if="row.page.items.length === 1 && row.page.items[0]"
              class="mx-1"
              :value="row.page.items[0].confidence"
            />
            <button
              v-else-if="row.page.items.length > 1"
              type="button"
              class="flex shrink-0 items-center gap-0.5 rounded px-1 text-xs tabular-nums text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
              :aria-expanded="isExpanded(pageKey(row.cluster, row.page))"
              :aria-label="
                t('studio.audit.pageOccurrences', {
                  page: row.page.page,
                  n: row.page.items.length,
                })
              "
              @click.stop="toggleExpand(pageKey(row.cluster, row.page))"
            >
              <ChevronRight
                :size="11"
                class="transition-transform"
                :class="
                  isExpanded(pageKey(row.cluster, row.page)) ? 'rotate-90' : ''
                "
              />
              ×{{ row.page.items.length }}
            </button>
          </div>

          <!-- An expanded occurrence of a cluster, or of one of its pages. -->
          <div
            v-else
            class="group/occ flex h-full items-center gap-2 rounded-md pr-2"
            :class="[
              row.underPage ? 'pl-[4.5rem]' : 'pl-12',
              activeEntityId === row.item.id ? 'bg-muted' : '',
              willRedact(row.item.id) ? '' : 'opacity-60',
              opens(row.item) ? 'cursor-pointer' : '',
            ]"
            @click="opens(row.item) && emit('focus-entity', row.item.id)"
          >
            <Checkbox
              :model-value="willRedact(row.item.id)"
              :aria-label="
                willRedact(row.item.id)
                  ? t('studio.audit.keep')
                  : t('studio.audit.redactThis')
              "
              @click.stop
              @update:model-value="setRedact([row.item], !willRedact(row.item.id))"
            />
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-1.5 self-stretch text-left text-xs text-muted-foreground"
              :class="opens(row.item) ? '' : 'cursor-default'"
              :disabled="!opens(row.item)"
            >
              <span
                class="truncate"
                :class="willRedact(row.item.id) ? '' : 'line-through'"
              >
                {{
                  row.ordinal
                    ? t("studio.audit.occurrence", { n: row.ordinal })
                    : locationLabel(row.item) || findingValue(row.item)
                }}
              </span>
            </button>

            <AuditRowActions
              :items="[row.item]"
              :active-entity-id="activeEntityId"
              hover="occ"
              @details="emit('view-details', $event)"
              @focus="emit('focus-entity', $event)"
            />
            <ConfidenceDots class="mx-1" :value="row.item.confidence" />
          </div>
        </div>
      </div>
    </div>

    <!-- Redaction footer: always pinned to the bottom (like the Detect tab's Run
         and the Review tab's CTA), so the Audit tab always has its primary action
         in the same place. It stays disabled until there's a completed detection
         with something to redact. -->
    <RedactionFooter
      :phase="phase"
      :redact-phase="redactPhase"
      :can-redact="canRedact"
      :redact-error="redactError"
      :output="output"
      :count="count + (added?.length ?? 0)"
      :effective-redact-count="effectiveRedactCount"
      @redact="emit('redact')"
      @download-output="emit('download-output')"
      @export-output="emit('export-output')"
    />
  </div>
</template>
