<script setup lang="ts">
import { useVirtualizer } from "@tanstack/vue-virtual";
import type {
	DocumentStage,
	ListWorkspaceDocuments,
	WorkspaceDocument,
	WorkspaceDocumentSummary,
} from "@nvisy/sdk/datatypes";
import { ChevronRight, Loader2 } from "@lucide/vue";
import type { Selection } from "#console/composables/useSelection";
import { EntityAvatar } from "#console/components/avatar";
import { Checkbox } from "#console/components/ui/checkbox";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
} from "#console/components/ui/context-menu";
import VirtualRowActions from "#console/components/ui/virtual-table/VirtualRowActions.vue";
import RowActionItems from "#console/components/pages/RowActionItems.vue";
import DocumentStageIcon, { type DocumentGroup } from "./DocumentStageIcon.vue";
import { personLabel } from "#console/utils/naming";

/*
 * The documents as one dense list, grouped by where each stands: those
 * awaiting a review, those to redact, those not yet detected, those whose
 * detection failed, and those redacted. Each group is its own paged query, so
 * its count is the server's and "Show more" loads more of it. A row opens the
 * document in the studio; its checkbox selects it, and its menu (or a
 * right-click) holds the rest.
 *
 * Without stages (a local workspace) it's one plain list of `documents`,
 * loading more as it scrolls.
 */
const props = defineProps<{
	documents: WorkspaceDocumentSummary[];
	/** The list's filters; their `stage` (the tab) narrows which groups show. */
	query: ListWorkspaceDocuments;
	/** Whether documents have stages to group by (a server workspace). */
	grouped: boolean;
	selection: Selection;
	loading?: boolean;
}>();

const emit = defineEmits<{
	view: [documentId: string];
	edit: [document: WorkspaceDocument];
	download: [document: WorkspaceDocument];
	delete: [document: WorkspaceDocument];
	export: [document: WorkspaceDocument];
	assign: [document: WorkspaceDocument];
	"bulk-open": [];
	"bulk-download": [];
	"bulk-export": [];
	"bulk-delete": [];
	"load-more": [];
}>();

const { t, locale } = useI18n();
const { resolveAvatarUrl } = useAvatarUrl();

const { documentActions } = useDocumentActions(props.selection, {
	view: (id) => emit("view", id),
	edit: (f) => emit("edit", f),
	download: (f) => emit("download", f),
	delete: (f) => emit("delete", f),
	exportDocument: (f) => emit("export", f),
	assign: (f) => emit("assign", f),
	bulkOpen: () => emit("bulk-open"),
	bulkDownload: () => emit("bulk-download"),
	bulkExport: () => emit("bulk-export"),
	bulkDelete: () => emit("bulk-delete"),
});

type GroupKey = DocumentGroup;
type StageGroup = Exclude<GroupKey, "other">;

/** The stages each group lists, in the list's order. */
const GROUP_STAGES: Record<StageGroup, DocumentStage[]> = {
	review: ["in_review"],
	redact: ["detected"],
	new: ["uploaded", "detecting"],
	failed: ["failed"],
	done: ["redacted", "approved"],
};

// The filters every group shares, and the stages the tab allows.
const filters = computed<ListWorkspaceDocuments>(() => {
	const { stage: _tab, ...rest } = props.query;
	return rest;
});
function stagesFor(group: StageGroup): DocumentStage[] {
	if (!props.grouped) return [];
	const tab = props.query.stage;
	return GROUP_STAGES[group].filter((stage) => !tab || tab.includes(stage));
}

// One query per group, fixed in number (composables can't be called in a
// loop over reactive data); a group the tab excludes fetches nothing.
const stageGroups = {
	review: useDocumentGroup(() => stagesFor("review"), filters),
	redact: useDocumentGroup(() => stagesFor("redact"), filters),
	new: useDocumentGroup(() => stagesFor("new"), filters),
	failed: useDocumentGroup(() => stagesFor("failed"), filters),
	done: useDocumentGroup(() => stagesFor("done"), filters),
} satisfies Record<StageGroup, ReturnType<typeof useDocumentGroup>>;
// Each group's size, from one count of every stage (shared with the tabs).
const { countOf } = useDocumentStageCounts(filters);

interface Group {
	key: GroupKey;
	rows: WorkspaceDocumentSummary[];
	total: number;
	hasMore: boolean;
	loadMore?: () => void;
	isLoadingMore: boolean;
}

const groups = computed<Group[]>(() => {
	if (!props.grouped)
		return [
			{
				key: "other",
				rows: props.documents,
				total: props.documents.length,
				hasMore: false,
				isLoadingMore: false,
			},
		];
	return (Object.keys(GROUP_STAGES) as StageGroup[])
		.map((key) => {
			const group = stageGroups[key];
			return {
				key,
				rows: group.documents.value,
				total: countOf(stagesFor(key)) ?? group.documents.value.length,
				hasMore: group.hasMore.value,
				loadMore: group.loadMore,
				isLoadingMore: group.isLoadingMore.value,
			};
		})
		.filter((group) => group.rows.length > 0);
});

// Headers only show when grouping by stage.

const collapsed = ref(new Set<GroupKey>());
function toggleGroup(key: GroupKey) {
	const next = new Set(collapsed.value);
	if (next.has(key)) next.delete(key);
	else next.add(key);
	collapsed.value = next;
}

/** The authored policies the latest detection ran under, by name. */
function policyNames(document: WorkspaceDocumentSummary): string[] {
	return (document.latestDetection?.policies ?? [])
		.filter((policy) => policy.kind === "authored")
		.map((policy) => policy.displayName);
}

const dayFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, { month: "short", day: "numeric" }),
);
const yearFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, {
			month: "short",
			day: "numeric",
			year: "numeric",
		}),
);
function shortDate(iso: string): string {
	const date = new Date(iso);
	return date.getFullYear() === new Date().getFullYear()
		? dayFormat.value.format(date)
		: yearFormat.value.format(date);
}

const selected = computed(() => props.selection.selected.value);

// The list flattened for the virtualizer: each group's header row (when
// headers show), then its documents unless the group is folded.
type Entry =
	| { kind: "header"; key: string; group: Group }
	| {
			kind: "row";
			key: string;
			row: WorkspaceDocumentSummary;
			policies: string[];
	  }
	| { kind: "more"; key: string; group: Group };

const entries = computed<Entry[]>(() =>
	groups.value.flatMap((group): Entry[] => [
		...(props.grouped
			? [{ kind: "header" as const, key: `group:${group.key}`, group }]
			: []),
		...(collapsed.value.has(group.key)
			? []
			: [
					...group.rows.map((row) => ({
						kind: "row" as const,
						key: row.id,
						row,
						policies: policyNames(row),
					})),
					...(group.hasMore
						? [{ kind: "more" as const, key: `more:${group.key}`, group }]
						: []),
				]),
	]),
);

// Header and "Show more" rows are 36px, document rows 40px, each with its rule.
const HEADER_HEIGHT = 36;
const ROW_HEIGHT = 40;
const scrollRef = ref<HTMLElement | null>(null);
const virtualizer = useVirtualizer(
	computed(() => ({
		count: entries.value.length,
		getScrollElement: () => scrollRef.value,
		estimateSize: (index: number) =>
			entries.value[index]?.kind === "row" ? ROW_HEIGHT : HEADER_HEIGHT,
		getItemKey: (index: number) => entries.value[index]?.key ?? index,
		overscan: 8,
	})),
);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

// A plain list loads more as it scrolls; groups load through "Show more".
function onScroll(event: Event) {
	if (props.grouped) return;
	const el = event.target as HTMLElement;
	if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) emit("load-more");
}
</script>

<template>
  <div
    ref="scrollRef"
    class="min-h-0 flex-1 overflow-auto"
    @scroll="onScroll"
  >
    <!-- Only the rows in view are drawn: the groups are flattened into header
         and document rows of fixed heights, and the virtualizer places them. -->
    <div class="relative min-w-[40rem]" :style="{ height: `${totalSize}px` }">
      <div
        v-for="item in virtualItems"
        :key="String(item.key)"
        class="absolute top-0 left-0 w-full"
        :style="{ transform: `translateY(${item.start}px)` }"
      >
        <template v-for="entry in [entries[item.index]!]" :key="entry.key">
        <button
          v-if="entry.kind === 'header'"
          type="button"
          class="flex h-9 w-full items-center gap-2 border-b border-border/60 bg-muted/60 px-4 text-left text-[13px] hover:bg-muted"
          :aria-expanded="!collapsed.has(entry.group.key)"
          @click="toggleGroup(entry.group.key)"
        >
          <ChevronRight
            :size="13"
            class="-ml-1 text-muted-foreground transition-transform duration-150"
            :class="{ 'rotate-90': !collapsed.has(entry.group.key) }"
          />
          <DocumentStageIcon :group="entry.group.key" />
          <span class="font-medium text-foreground">
            {{ t(`documents.groups.${entry.group.key}`) }}
          </span>
          <span class="text-muted-foreground tabular-nums">{{ entry.group.total }}</span>
        </button>
        <button
          v-else-if="entry.kind === 'more'"
          type="button"
          class="flex h-9 w-full items-center gap-2 border-b border-border/60 pl-[3.25rem] text-left text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground disabled:opacity-60"
          :disabled="entry.group.isLoadingMore"
          @click="entry.group.loadMore?.()"
        >
          <Loader2 v-if="entry.group.isLoadingMore" :size="13" class="animate-spin" />
          {{
            t("documents.list.showMore", {
              n: entry.group.total - entry.group.rows.length,
            })
          }}
        </button>
        <ContextMenu v-else>
          <ContextMenuTrigger as-child>
            <div
              role="link"
              tabindex="0"
              class="group grid h-10 cursor-pointer grid-cols-[1.125rem_2.75rem_minmax(0,1fr)_auto_6.5rem_1.25rem_4.5rem_1.75rem] items-center gap-3 border-b border-border/60 pr-2 pl-4 text-[13px] hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              :class="{ 'bg-muted/40': selected.has(entry.row.id) }"
              @click="emit('view', entry.row.id)"
              @keydown.enter="emit('view', entry.row.id)"
            >
              <!-- The file glyph, swapped for a checkbox on hover or once
                   anything is selected. -->
              <span class="relative flex size-4.5 items-center justify-center" @click.stop>
                <component
                  :is="getFileIconForExtension(entry.row.extension)"
                  :size="15"
                  class="text-muted-foreground group-hover:opacity-0"
                  :class="{ 'opacity-0': selected.size > 0 }"
                />
                <Checkbox
                  class="absolute opacity-0 group-hover:opacity-100"
                  :class="{ 'opacity-100': selected.size > 0 }"
                  :aria-label="t('documents.list.select', { name: entry.row.displayName })"
                  :model-value="selected.has(entry.row.id)"
                  @update:model-value="selection.toggle(entry.row.id)"
                />
              </span>
              <span class="truncate font-mono text-[11px] uppercase text-muted-foreground">
                {{ entry.row.extension }}
              </span>
              <span class="flex min-w-0 items-center gap-2">
                <span class="truncate text-foreground" :title="entry.row.displayName">
                  {{ entry.row.displayName }}
                </span>
                <Loader2
                  v-if="entry.row.stage === 'detecting'"
                  :size="13"
                  class="shrink-0 animate-spin text-muted-foreground"
                  :aria-label="t('documents.stage.detecting')"
                />
                <span
                  v-if="entry.row.stage === 'approved'"
                  class="shrink-0 text-xs text-emerald-600 dark:text-emerald-400"
                >
                  {{ t("documents.stage.approved") }}
                </span>
              </span>
              <span class="flex min-w-0 justify-end">
                <span
                  v-if="entry.policies.length"
                  class="flex h-[1.375rem] max-w-56 items-center gap-1.5 rounded-full border border-border bg-background px-2 text-xs text-muted-foreground"
                  :title="entry.policies.join(', ')"
                >
                  <span class="size-1.5 shrink-0 rounded-full bg-signal" />
                  <span class="truncate">{{ entry.policies[0] }}</span>
                  <span v-if="entry.policies.length > 1" class="shrink-0">
                    +{{ entry.policies.length - 1 }}
                  </span>
                </span>
              </span>
              <span class="text-right text-xs whitespace-nowrap text-muted-foreground">
                <template v-if="entry.row.latestDetection?.findingCount !== undefined">
                  {{
                    t(
                      "documents.list.findings",
                      entry.row.latestDetection.findingCount,
                    )
                  }}
                </template>
              </span>
              <EntityAvatar
                :name="personLabel(entry.row.uploadedBy)"
                :src="resolveAvatarUrl(entry.row.uploadedBy.avatarUrl)"
                size="xs"
                :title="personLabel(entry.row.uploadedBy)"
              />
              <time
                :datetime="entry.row.updatedAt"
                class="text-right text-xs whitespace-nowrap text-muted-foreground"
              >
                {{ shortDate(entry.row.updatedAt) }}
              </time>
              <VirtualRowActions
                :actions="documentActions(entry.row)"
                :menu-label="t('documents.list.actions', { name: entry.row.displayName })"
                compact
              />
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <RowActionItems :actions="documentActions(entry.row)" variant="context" />
          </ContextMenuContent>
        </ContextMenu>
        </template>
      </div>
    </div>

    <div v-if="loading" class="flex justify-center py-4 text-muted-foreground">
      <Loader2 :size="16" class="animate-spin" />
    </div>
  </div>
</template>
