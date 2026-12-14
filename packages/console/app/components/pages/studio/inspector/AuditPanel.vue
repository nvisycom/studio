<script setup lang="ts">
import {
	ChevronRight,
	CornerUpRight,
	Info,
	Plus,
	ScanSearch,
	TriangleAlert,
	X,
} from "@lucide/vue";
import { useVirtualizer } from "@tanstack/vue-virtual";
import type { StudioDetectionPhase } from "#console/composables/studio/useStudioDetection";
import type {
	RedactionOutput,
	StudioRedactPhase,
} from "#console/composables/studio/useStudioRedaction";
import type { EntityCluster } from "#console/composables/studio/useEntities";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import type {
	StudioCategorizedGroup,
	StudioEntityView,
} from "#console/composables/studio/useStudioEntities";
import RedactionFooter from "./RedactionFooter.vue";
import { ConfidenceDots } from "#console/components/pages/studio/entities";
import { EmptyState, LoadingState } from "#console/components/shared";
import { Checkbox } from "#console/components/ui/checkbox";

/**
 * The inspector audit list: a leading checkbox per row (checked = will be
 * redacted, the default), a subtle confidence, hover-revealed reveal/details
 * actions, and identical values collapsed into one row with an expandable
 * occurrence count.
 *
 * A document can carry thousands of findings, so the list is virtual: it's
 * flattened into fixed-height rows and only those in view are rendered.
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
 * which the reviewer never sees, so it's located by its page.
 */
function locationLabel(entity: StudioEntityView): string {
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

// Whether an entity can be located in the document/image/audio (highlighted +
// focused). Text entities detected only in metadata (e.g. a DOCX hyperlink target)
// can't; their value still shows but the row isn't clickable. Image and audio
// entities always have a box/span, so they're always locatable.
const isLocatable = (e: StudioEntityView) =>
	e.modality === "image" || e.modality === "audio" || e.locatable !== false;
// A cluster is locatable when its representative occurrence is.
const clusterLocatable = (cluster: EntityCluster<StudioEntityView>) =>
	isLocatable(cluster.lead);

// Why a row can't be revealed: a PDF entity in text the page never shows is
// hidden (a quiet tag); one whose geometry is unusable "should" have had a
// position (a warning icon); one with no position at all (a DOCX metadata target)
// is just metadata (a quiet tag).
const isHidden = (e: StudioEntityView) => e.modality === "text" && !!e.hidden;
const hasPage = (e: StudioEntityView) =>
	e.modality === "text" && e.page != null && !e.hidden;

/**
 * The list's groups: one per label, in category order, each carrying its
 * category for the dot's colour. A group is shaped like a one-label category,
 * so the category's bulk redact/keep helpers act on it.
 */
const labelGroups = computed(() =>
	props.categorizedGroups.flatMap((section) =>
		section.labels.map((group) => ({
			key: `${section.category ?? ""}:${group.label}`,
			category: section.category,
			name: group.name,
			count: group.clusters.reduce((n, c) => n + c.items.length, 0),
			clusters: group.clusters,
			section: { ...section, labels: [group] } as StudioCategorizedGroup,
		})),
	),
);

type LabelGroup = (typeof labelGroups.value)[number];

// Labels the reviewer folded away; every label starts open.
const collapsedLabels = ref<Set<string>>(new Set());
function toggleLabel(key: string) {
	const next = new Set(collapsedLabels.value);
	if (next.has(key)) next.delete(key);
	else next.add(key);
	collapsedLabels.value = next;
}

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
	| { kind: "label"; key: string; group: LabelGroup }
	| { kind: "cluster"; key: string; cluster: EntityCluster<StudioEntityView> }
	| { kind: "occurrence"; key: string; item: StudioEntityView };

/** Row heights (px): headers take 32, entries 28. */
const HEADER_HEIGHT = 32;
const ENTRY_HEIGHT = 28;
/** Space above the first row and below the last (px). */
const LIST_PADDING = 4;

/**
 * The list as rows: the reviewer's own additions under their header, then each
 * label's header followed, unless it's collapsed, by its clusters, each with its
 * occurrences when expanded.
 */
const rows = computed<AuditRow[]>(() => {
	const out: AuditRow[] = [];
	if (props.added?.length) {
		out.push({ kind: "added-header", key: "added" });
		for (const item of props.added)
			out.push({ kind: "added", key: `added:${item.id}`, item });
	}
	for (const group of labelGroups.value) {
		out.push({ kind: "label", key: `label:${group.key}`, group });
		if (collapsedLabels.value.has(group.key)) continue;
		for (const cluster of group.clusters) {
			out.push({
				kind: "cluster",
				key: `cluster:${group.key}:${cluster.key}`,
				cluster,
			});
			if (!isExpanded(cluster.key)) continue;
			for (const item of cluster.items)
				out.push({ kind: "occurrence", key: `occurrence:${item.id}`, item });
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
				const kind = list[index]?.kind;
				return kind === "label" || kind === "added-header"
					? HEADER_HEIGHT
					: ENTRY_HEIGHT;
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

/**
 * The row standing for an entity: its own (an addition, or an expanded
 * occurrence), else the cluster that holds it.
 */
function rowIndexOf(id: string): number {
	return rows.value.findIndex(
		(row) =>
			((row.kind === "added" || row.kind === "occurrence") &&
				row.item.id === id) ||
			(row.kind === "cluster" && row.cluster.items.some((e) => e.id === id)),
	);
}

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
  <div class="flex h-full min-h-0 flex-col">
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

      <!-- The entities the reviewer added by selecting text, then one
           collapsible group per label, expanded by default. Only the rows in
           view are rendered, each placed at its offset in the full list. -->
      <div
        v-else-if="phase === 'complete'"
        class="relative"
        :style="{ height: `${virtualizer.getTotalSize()}px` }"
      >
        <div
          v-for="{ virtual, row } in visibleRows"
          :key="row.key"
          class="absolute inset-x-0 top-0 px-1 py-px"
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
            <span class="text-muted-foreground tabular-nums">{{ added?.length }}</span>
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

          <!-- One header per label: a bulk redact/keep checkbox, the category's
               dot, the label and its count, folding its rows away. -->
          <div
            v-else-if="row.kind === 'label'"
            class="group/label flex h-full items-center"
          >
            <div
              class="flex h-[1.875rem] flex-1 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-muted/50"
              @click="toggleLabel(row.group.key)"
            >
              <Checkbox
                :model-value="categoryChecked(row.group.section)"
                :aria-label="t('studio.audit.redactCategory', { name: row.group.name })"
                @click.stop
                @update:model-value="toggleCategory(row.group.section)"
              />
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left text-[13px]"
                :aria-expanded="!collapsedLabels.has(row.group.key)"
              >
                <span
                  class="category-dot size-1.5! shrink-0"
                  :data-category="row.group.category ?? undefined"
                  aria-hidden="true"
                />
                <span class="truncate font-medium text-foreground">
                  {{ row.group.name }}
                </span>
                <span class="text-muted-foreground tabular-nums">
                  {{ row.group.count }}
                </span>
                <ChevronRight
                  :size="12"
                  class="ml-auto shrink-0 text-muted-foreground opacity-0 transition-transform group-hover/label:opacity-100"
                  :class="collapsedLabels.has(row.group.key) ? '' : 'rotate-90'"
                />
              </button>
            </div>
          </div>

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
              clusterLocatable(row.cluster) ? 'cursor-pointer' : '',
            ]"
            @click="clusterLocatable(row.cluster) && emit('focus-entity', row.cluster.lead.id)"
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
              :class="clusterLocatable(row.cluster) ? '' : 'cursor-default'"
              :disabled="!clusterLocatable(row.cluster)"
            >
              <span
                class="truncate"
                :class="clusterAllRedact(row.cluster) ? '' : 'line-through'"
              >
                {{ findingValue(row.cluster.lead) || locationLabel(row.cluster.lead) }}
              </span>
              <!-- In text the page never shows: a quiet tag, explained on hover. -->
              <span
                v-if="isHidden(row.cluster.lead)"
                class="shrink-0 rounded bg-muted-foreground/15 px-1 text-[11px] text-muted-foreground"
                :title="t('studio.audit.hiddenHint')"
              >
                {{ t("studio.audit.hidden") }}
              </span>
              <!-- Metadata-only (no position by design): a quiet tag. -->
              <span
                v-else-if="!clusterLocatable(row.cluster) && !hasPage(row.cluster.lead)"
                class="shrink-0 rounded bg-muted-foreground/15 px-1 text-[11px] text-muted-foreground"
              >
                {{ t("studio.audit.metadata") }}
              </span>
            </button>

            <!-- Details + reveal, hover-revealed. -->
            <div
              class="flex shrink-0 items-center opacity-0 focus-within:opacity-100 group-hover/row:opacity-100"
            >
              <button
                type="button"
                class="rounded p-1 text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
                :title="t('studio.audit.viewDetails')"
                :aria-label="t('studio.audit.viewDetails')"
                @click.stop="emit('view-details', row.cluster.lead)"
              >
                <Info :size="13" />
              </button>
              <button
                v-if="clusterLocatable(row.cluster)"
                type="button"
                class="rounded p-1 text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
                :title="t('studio.audit.revealInDocument')"
                :aria-label="t('studio.audit.revealInDocument')"
                @click.stop="emit('focus-entity', row.cluster.lead.id)"
              >
                <CornerUpRight :size="13" />
              </button>
            </div>

            <!-- Location unavailable (invalid geometry): a persistent warning
                 explaining why the row can't be revealed. -->
            <TriangleAlert
              v-if="!clusterLocatable(row.cluster) && hasPage(row.cluster.lead)"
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

          <!-- An expanded occurrence of a cluster. -->
          <div
            v-else
            class="group/occ flex h-full items-center gap-2 rounded-md pr-2 pl-12"
            :class="[
              activeEntityId === row.item.id ? 'bg-muted' : '',
              willRedact(row.item.id) ? '' : 'opacity-60',
              isLocatable(row.item) ? 'cursor-pointer' : '',
            ]"
            @click="isLocatable(row.item) && emit('focus-entity', row.item.id)"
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
              class="min-w-0 flex-1 self-stretch truncate text-left text-xs text-muted-foreground"
              :class="[
                willRedact(row.item.id) ? '' : 'line-through',
                isLocatable(row.item) ? '' : 'cursor-default',
              ]"
              :disabled="!isLocatable(row.item)"
            >
              {{ locationLabel(row.item) || findingValue(row.item) }}
            </button>
            <button
              v-if="isLocatable(row.item)"
              type="button"
              class="shrink-0 rounded p-1 text-muted-foreground opacity-0 hover:bg-muted-foreground/10 hover:text-foreground focus-visible:opacity-100 group-hover/occ:opacity-100"
              :title="t('studio.audit.revealInDocument')"
              :aria-label="t('studio.audit.revealInDocument')"
              @click.stop="emit('focus-entity', row.item.id)"
            >
              <CornerUpRight :size="12" />
            </button>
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
