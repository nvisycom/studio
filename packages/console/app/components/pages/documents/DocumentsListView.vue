<script setup lang="ts">
import { useVirtualizer } from "@tanstack/vue-virtual";
import type {
	WorkspaceDocument,
	WorkspaceDocumentSummary,
} from "@nvisy/sdk/datatypes";
import { ChevronRight, Loader2 } from "@lucide/vue";
import type { Selection } from "#console/composables/useSelection";
import type { DocumentGroupView } from "#console/composables/documents/useDocumentGroup";
import { Button } from "#console/components/ui/button";
import { EntityAvatar } from "#console/components/avatar";
import { Checkbox } from "#console/components/ui/checkbox";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
} from "#console/components/ui/context-menu";
import VirtualRowActions from "#console/components/ui/virtual-table/VirtualRowActions.vue";
import RowActionItems from "#console/components/pages/RowActionItems.vue";
import DocumentStageIcon from "./DocumentStageIcon.vue";
import { personLabel } from "#console/utils/naming";

/*
 * The documents as one dense list, grouped by where each stands: those
 * awaiting a review, those to redact, those not yet detected, those whose
 * detection failed, and those redacted (a local folder's, without stages, are
 * one group). Each group is its own paged query, and "Show more" loads more
 * of it (a load that fails says so, and clicking tries again); a group that
 * failed to load says so and offers a retry. A group's header folds it and
 * selects its loaded documents. A row opens the document in the studio; its
 * checkbox selects it, and its menu (or a right-click) holds the rest.
 */
const props = defineProps<{
	groups: DocumentGroupView[];
	selection: Selection;
}>();

const emit = defineEmits<{
	view: [documentId: string];
	edit: [document: WorkspaceDocument];
	download: [document: WorkspaceDocument];
	"download-redacted": [document: WorkspaceDocument];
	delete: [document: WorkspaceDocument];
	export: [document: WorkspaceDocument];
	assign: [document: WorkspaceDocument];
	"bulk-open": [];
	"bulk-download": [];
	"bulk-export": [];
	"bulk-delete": [];
}>();

const { t, locale } = useI18n();
const { resolveAvatarUrl } = useAvatarUrl();

const { documentActions } = useDocumentActions(props.selection, {
	view: (id) => emit("view", id),
	edit: (f) => emit("edit", f),
	download: (f) => emit("download", f),
	downloadRedacted: (f) => emit("download-redacted", f),
	delete: (f) => emit("delete", f),
	exportDocument: (f) => emit("export", f),
	assign: (f) => emit("assign", f),
	bulkOpen: () => emit("bulk-open"),
	bulkDownload: () => emit("bulk-download"),
	bulkExport: () => emit("bulk-export"),
	bulkDelete: () => emit("bulk-delete"),
});

type GroupKey = DocumentGroupView["key"];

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

/** Whether all, some or none of a group's loaded documents are selected. */
function groupSelection(group: DocumentGroupView): boolean | "indeterminate" {
	const count = group.rows.filter((row) => selected.value.has(row.id)).length;
	if (count === 0) return false;
	return count === group.rows.length ? true : "indeterminate";
}
function toggleGroupSelection(group: DocumentGroupView) {
	props.selection.setMany(
		group.rows.map((row) => row.id),
		groupSelection(group) !== true,
	);
}

// The list flattened for the virtualizer: each group's header row, then its
// documents (or why they didn't load) unless the group is folded.
type Entry =
	| { kind: "header"; key: string; group: DocumentGroupView }
	| {
			kind: "row";
			key: string;
			row: WorkspaceDocumentSummary;
			policies: string[];
	  }
	| { kind: "more"; key: string; group: DocumentGroupView }
	| { kind: "failed"; key: string; group: DocumentGroupView };

const entries = computed<Entry[]>(() =>
	props.groups.flatMap((group): Entry[] => [
		{ kind: "header" as const, key: `group:${group.key}`, group },
		...(collapsed.value.has(group.key)
			? []
			: group.error
				? [{ kind: "failed" as const, key: `failed:${group.key}`, group }]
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
</script>

<template>
  <div
    ref="scrollRef"
    class="min-h-0 flex-1 overflow-auto"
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
        <div
          v-if="entry.kind === 'header'"
          class="group flex h-9 w-full items-center border-b border-border/60 bg-muted/60 pl-4 text-[13px] hover:bg-muted"
        >
          <!-- Selects the group's loaded documents; shown like a row's. -->
          <span class="flex size-4.5 shrink-0 items-center justify-center">
            <Checkbox
              v-if="entry.group.rows.length"
              class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              :class="{ 'opacity-100': selected.size > 0 }"
              :aria-label="t('documents.list.selectGroup', { name: t(`documents.groups.${entry.group.key}`) })"
              :model-value="groupSelection(entry.group)"
              @update:model-value="toggleGroupSelection(entry.group)"
            />
          </span>
          <button
            type="button"
            class="flex h-full flex-1 items-center gap-2 pr-4 pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
            :aria-expanded="!collapsed.has(entry.group.key)"
            @click="toggleGroup(entry.group.key)"
          >
            <ChevronRight
              :size="13"
              class="text-muted-foreground transition-transform duration-150"
              :class="{ 'rotate-90': !collapsed.has(entry.group.key) }"
            />
            <DocumentStageIcon :group="entry.group.key" />
            <span class="font-medium text-foreground">
              {{ t(`documents.groups.${entry.group.key}`) }}
            </span>
            <span
              v-if="!entry.group.error && entry.group.total !== null"
              class="text-muted-foreground tabular-nums"
            >
              {{ entry.group.total }}
            </span>
          </button>
        </div>
        <div
          v-else-if="entry.kind === 'failed'"
          class="flex h-9 w-full items-center gap-3 border-b border-border/60 pr-4 pl-[3.25rem] text-xs text-muted-foreground"
        >
          <span class="truncate">{{ t("documents.list.groupFailed") }}</span>
          <Button variant="ghost" size="sm" @click="entry.group.retry()">
            {{ t("error.actions.retry") }}
          </Button>
        </div>
        <button
          v-else-if="entry.kind === 'more'"
          type="button"
          class="flex h-9 w-full items-center gap-2 border-b border-border/60 pl-[3.25rem] text-left text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground disabled:opacity-60"
          :disabled="entry.group.isLoadingMore"
          @click="entry.group.loadMore()"
        >
          <Loader2 v-if="entry.group.isLoadingMore" :size="13" class="animate-spin" />
          <span v-if="entry.group.loadMoreError" class="text-destructive">
            {{ t("documents.list.showMoreFailed") }}
          </span>
          <template v-else>
            {{
              entry.group.remaining === null
                ? t("documents.list.showMore")
                : t("documents.list.showMoreLeft", { n: entry.group.remaining })
            }}
          </template>
        </button>
        <ContextMenu v-else>
          <ContextMenuTrigger as-child>
            <div
              role="link"
              tabindex="0"
              class="group grid h-10 cursor-pointer grid-cols-[1.125rem_2.75rem_minmax(0,1fr)_auto_6.5rem_1.25rem_4.5rem_1.75rem] items-center gap-3 border-b border-border/60 pr-2 pl-4 text-[13px] hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              :class="{ 'bg-muted/40': selected.has(entry.row.id) }"
              @click="emit('view', entry.row.id)"
              @keydown.enter.self="emit('view', entry.row.id)"
            >
              <!-- The file glyph, swapped for a checkbox on hover or once
                   anything is selected. -->
              <span class="group/check relative flex size-4.5 items-center justify-center" @click.stop>
                <component
                  :is="getFileIconForExtension(entry.row.extension)"
                  :size="15"
                  class="text-muted-foreground group-hover:opacity-0 group-has-[:focus-visible]/check:opacity-0"
                  :class="{ 'opacity-0': selected.size > 0 }"
                />
                <Checkbox
                  class="absolute opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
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
                <!-- A local original has no stage, but one with a redaction
                     on disk reads as redacted. -->
                <span
                  v-else-if="!entry.row.stage && entry.row.hasRedaction"
                  class="shrink-0 text-xs text-muted-foreground"
                >
                  {{ t("documents.stage.redacted") }}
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

  </div>
</template>
