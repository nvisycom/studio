<script setup lang="ts">
import {
	ChevronRight,
	CornerUpRight,
	Info,
	Loader2,
	Plus,
	ScanSearch,
	TriangleAlert,
	X,
} from "@lucide/vue";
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
import { EmptyState } from "#console/components/shared";
import { Button } from "#console/components/ui/button";
import { Checkbox } from "#console/components/ui/checkbox";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "#console/components/ui/collapsible";

/**
 * The inspector audit list: a leading checkbox per row (checked = will be
 * redacted, the default), a subtle
 * confidence, hover-revealed reveal/details actions, and identical values
 * collapsed into one row with an expandable occurrence count.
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
	/** Detected entities (any modality), in document order. */
	entities: StudioEntityView[];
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

const confidencePct = useConfidenceFormat();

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
 * A short location descriptor for an entity, by modality: a tabular cell, a text
 * byte range, an audio time span, or empty for an image entity (its box has no
 * compact text form).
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
	return t("studio.audit.bytes", { start: entity.start, end: entity.end });
}

/** The primary label for an added-entity row: its matched text when it has one
 * (text spans), else a modality descriptor (a drawn image region / an audio span
 * carry no text value). */
function addedValueLabel(entity: StudioEntityView): string {
	if (entity.text) return entity.text;
	if (entity.modality === "audio")
		return t("studio.audit.timeSpan", {
			start: formatTimecode(entity.span.start),
			end: formatTimecode(entity.span.end),
		});
	return t("studio.audit.imageRegion");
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

// A non-locatable entity that nonetheless has a page (a PDF entity whose geometry
// is unusable) "should" have had a position — shown as a warning icon — whereas
// one with no position at all (a DOCX metadata target) is just metadata.
const hasPage = (e: StudioEntityView) =>
	e.modality === "text" && e.page != null;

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

// A collapsed cluster reads as active when any of its occurrences is focused.
function clusterActiveClass(cluster: EntityCluster<StudioEntityView>): string {
	return cluster.items.some((e) => e.id === props.activeEntityId)
		? "bg-muted"
		: "hover:bg-muted/40";
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- Body -->
    <div class="min-h-0 flex-1 overflow-y-auto">
      <!-- Error -->
      <div
        v-if="phase === 'failed'"
        class="m-3 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3"
      >
        <TriangleAlert :size="16" class="mt-0.5 shrink-0 text-destructive" />
        <p class="text-xs text-destructive">{{ errorMessage }}</p>
      </div>

      <!-- Restoring a previous detection -->
      <div
        v-else-if="phase === 'restoring'"
        class="flex h-full items-center justify-center"
      >
        <Loader2 :size="24" class="animate-spin text-muted-foreground" />
      </div>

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

      <!-- Two-tier entity list: category → label group → cluster rows. Each
           category is collapsible, expanded by default. Plus a band for entities
           the reviewer added by selecting text. -->
      <template v-else-if="phase === 'complete'">
        <!-- Added by the reviewer — mirrors a category section so it reads as one
             of the tiers, with a "+" marker instead of a category dot. -->
        <section v-if="added?.length">
          <div class="mx-1 mt-1 flex h-[1.875rem] items-center gap-2 px-2 text-[13px]">
            <Plus :size="13" class="shrink-0 text-emerald-600 dark:text-emerald-500" />
            <span class="font-medium text-foreground">{{ t("studio.audit.addedByYou") }}</span>
            <span class="text-muted-foreground tabular-nums">{{ added.length }}</span>
          </div>
          <div class="px-1 pb-1">
            <div
              v-for="item in added"
              :key="item.id"
              class="group/row flex h-7 items-center gap-2 rounded-md pr-2 pl-8"
              :class="
                activeEntityId === item.id ? 'bg-muted' : 'hover:bg-muted/40'
              "
            >
              <button
                type="button"
                class="min-w-0 flex-1 truncate text-left text-[13px] text-foreground"
                @click="emit('focus-entity', item.id)"
              >
                {{ addedValueLabel(item) }}
                <span class="ml-1 text-xs text-muted-foreground">
                  {{ labelName(item.label) }}
                </span>
              </button>
              <button
                type="button"
                class="shrink-0 rounded p-1 text-muted-foreground opacity-0 hover:bg-muted-foreground/10 hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100"
                :title="t('studio.audit.removeAdded')"
                :aria-label="t('studio.audit.removeAdded')"
                @click.stop="emit('remove-added', item.id)"
              >
                <X :size="13" />
              </button>
            </div>
          </div>
        </section>

        <!-- One group per label: a bulk redact/keep checkbox, the category's
             dot, the label and its count; then a row per distinct value. -->
        <div class="px-1 py-1">
          <Collapsible
            v-for="group in labelGroups"
            :key="group.key"
            as="section"
            default-open
            class="group/label py-0.5"
          >
            <div
              class="flex h-[1.875rem] items-center gap-2 rounded-md px-2 hover:bg-muted/50"
            >
              <Checkbox
                :model-value="categoryChecked(group.section)"
                :aria-label="t('studio.audit.redactCategory', { name: group.name })"
                @update:model-value="toggleCategory(group.section)"
              />
              <CollapsibleTrigger
                class="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
              >
                <span
                  class="category-dot size-1.5! shrink-0"
                  :data-category="group.category ?? undefined"
                  aria-hidden="true"
                />
                <span class="truncate font-medium text-foreground">
                  {{ group.name }}
                </span>
                <span class="text-muted-foreground tabular-nums">
                  {{ group.count }}
                </span>
                <ChevronRight
                  :size="12"
                  class="ml-auto shrink-0 text-muted-foreground opacity-0 transition-transform group-hover/label:opacity-100 group-data-[state=open]/label:rotate-90"
                />
              </CollapsibleTrigger>
            </div>

            <CollapsibleContent>
              <template v-for="cluster in group.clusters" :key="cluster.key">
                <!-- Cluster row: the value, hover actions, then the confidence or
                     ×N. Its group's checkbox redacts or keeps them all; a row's
                     own checkbox shows on hover. -->
                <div
                  class="group/row flex h-7 items-center gap-2 rounded-md pr-2 pl-6"
                  :class="[
                    clusterActiveClass(cluster),
                    clusterAllRedact(cluster) ? '' : 'opacity-60',
                  ]"
                >
                  <Checkbox
                    :model-value="clusterChecked(cluster)"
                    :aria-label="
                      clusterAllRedact(cluster)
                        ? t('studio.audit.keep')
                        : t('studio.audit.redactThis')
                    "
                    @update:model-value="toggleCluster(cluster)"
                  />
                  <button
                    type="button"
                    class="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[13px] text-foreground"
                    :class="clusterLocatable(cluster) ? '' : 'cursor-default'"
                    :disabled="!clusterLocatable(cluster)"
                    @click="clusterLocatable(cluster) && emit('focus-entity', cluster.lead.id)"
                  >
                    <span
                      class="truncate"
                      :class="clusterAllRedact(cluster) ? '' : 'line-through'"
                    >
                      {{ cluster.lead.text || locationLabel(cluster.lead) }}
                    </span>
                    <!-- Metadata-only (no position by design): a quiet tag. -->
                    <span
                      v-if="!clusterLocatable(cluster) && !hasPage(cluster.lead)"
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
                      @click.stop="emit('view-details', cluster.lead)"
                    >
                      <Info :size="13" />
                    </button>
                    <button
                      v-if="clusterLocatable(cluster)"
                      type="button"
                      class="rounded p-1 text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
                      :title="t('studio.audit.revealInDocument')"
                      :aria-label="t('studio.audit.revealInDocument')"
                      @click.stop="emit('focus-entity', cluster.lead.id)"
                    >
                      <CornerUpRight :size="13" />
                    </button>
                  </div>

                  <!-- Location unavailable (invalid geometry): a persistent
                       warning explaining why the row can't be revealed. -->
                  <TriangleAlert
                    v-if="!clusterLocatable(cluster) && hasPage(cluster.lead)"
                    :size="13"
                    class="shrink-0 text-amber-600 dark:text-amber-500"
                    :aria-label="t('studio.audit.locationUnavailable')"
                    :title="t('studio.audit.locationUnavailableHint')"
                  />

                  <button
                    v-if="cluster.items.length > 1"
                    type="button"
                    class="flex shrink-0 items-center gap-0.5 rounded px-1 text-xs tabular-nums text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
                    :aria-expanded="isExpanded(cluster.key)"
                    :aria-label="t('studio.audit.occurrences', { n: cluster.items.length })"
                    @click.stop="toggleExpand(cluster.key)"
                  >
                    <ChevronRight
                      :size="11"
                      class="transition-transform"
                      :class="isExpanded(cluster.key) ? 'rotate-90' : ''"
                    />
                    ×{{ cluster.items.length }}
                  </button>
                  <span
                    v-else
                    class="shrink-0 text-xs tabular-nums text-muted-foreground"
                  >
                    {{ confidencePct(cluster.lead.confidence) }}
                  </span>
                </div>

                <!-- Expanded occurrences of this cluster. -->
                <template v-if="isExpanded(cluster.key)">
                  <div
                    v-for="item in cluster.items"
                    :key="item.id"
                    class="group/occ flex h-7 items-center gap-2 rounded-md pr-2 pl-12"
                    :class="[
                      activeEntityId === item.id ? 'bg-muted' : '',
                      willRedact(item.id) ? '' : 'opacity-60',
                    ]"
                  >
                    <Checkbox
                      :model-value="willRedact(item.id)"
                      :aria-label="
                        willRedact(item.id)
                          ? t('studio.audit.keep')
                          : t('studio.audit.redactThis')
                      "
                      @update:model-value="setRedact([item], !willRedact(item.id))"
                    />
                    <button
                      type="button"
                      class="min-w-0 flex-1 truncate text-left text-xs text-muted-foreground"
                      :class="[
                        willRedact(item.id) ? '' : 'line-through',
                        isLocatable(item) ? '' : 'cursor-default',
                      ]"
                      :disabled="!isLocatable(item)"
                      @click="isLocatable(item) && emit('focus-entity', item.id)"
                    >
                      {{ locationLabel(item) || findingValue(item) }}
                    </button>
                    <button
                      v-if="isLocatable(item)"
                      type="button"
                      class="shrink-0 rounded p-1 text-muted-foreground opacity-0 hover:bg-muted-foreground/10 hover:text-foreground focus-visible:opacity-100 group-hover/occ:opacity-100"
                      :title="t('studio.audit.revealInDocument')"
                      :aria-label="t('studio.audit.revealInDocument')"
                      @click.stop="emit('focus-entity', item.id)"
                    >
                      <CornerUpRight :size="12" />
                    </button>
                  </div>
                </template>
              </template>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </template>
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
      :count="count"
      :effective-redact-count="effectiveRedactCount"
      @redact="emit('redact')"
      @download-output="emit('download-output')"
      @export-output="emit('export-output')"
    />
  </div>
</template>
