<script setup lang="ts">
import {
	Check,
	ChevronDown,
	CircleAlert,
	ClipboardCheck,
	FileText,
} from "@lucide/vue";
import type { ReviewStatus, WorkspaceReview } from "@nvisy/sdk/datatypes";
import type { VirtualColumn } from "#console/components/ui/virtual-table";
import { VirtualTable } from "#console/components/ui/virtual-table";
import { Button } from "#console/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#console/components/ui/popover";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "#console/components/ui/command";
import ReviewAssigneeFilter from "./ReviewAssigneeFilter.vue";
import { personLabel } from "#console/utils/naming";
import ReviewStatusControl from "./ReviewStatusControl.vue";
import { REVIEW_STATUSES } from "#console/utils/reviews";

/** Workspace reviews, filtered by status and optionally by assignee. */
const { t } = useI18n();
const { wLink } = useWorkspaceLink();
const { resolveAvatarUrl } = useAvatarUrl();
const { relativeTime } = useRelativeTime();

const statusOpen = ref(false);
const statusFilter = ref<"all" | ReviewStatus>("all");

// The assignee filter lives in the URL (`?assignee=`), so a link, a reload or
// the sidebar's "My reviews" (`?assignee=me`) opens the list filtered. Choosing
// yourself writes "me", so the sidebar marks "My reviews" exactly while the
// list shows yours.
const route = useRoute();
const router = useRouter();
const {
	accountId,
	error: accountError,
	refresh: refreshAccount,
} = useAccount();
const assigneeParam = computed(() =>
	typeof route.query.assignee === "string" ? route.query.assignee : null,
);
const assignee = computed<string>({
	get: () =>
		assigneeParam.value === "me"
			? (accountId.value ?? "all")
			: (assigneeParam.value ?? "all"),
	set: (chosen) => {
		const param =
			chosen === "all" ? undefined : chosen === accountId.value ? "me" : chosen;
		router.replace({ query: { ...route.query, assignee: param } });
	},
});

// "My reviews" can't filter without your account id: the list waits for it
// (rather than showing every assignee's reviews first), and says so with a
// retry if it fails to load.
const waitingOnAccount = computed(
	() => assigneeParam.value === "me" && !accountId.value,
);
const accountFailed = computed(
	() => waitingOnAccount.value && !!accountError.value,
);

const query = computed(() => {
	if (waitingOnAccount.value) return null;
	return {
		...(assignee.value !== "all" ? { assignee: assignee.value } : {}),
		...(statusFilter.value !== "all"
			? { reviewStatus: statusFilter.value }
			: {}),
		limit: 50,
	};
});

const { reviews, hasMore, loadMore, isLoadingMore, isLoading } =
	useReviews(query);

const rows = computed(() => reviews.value);

const columns = computed<VirtualColumn<WorkspaceReview>[]>(() => [
	{
		key: "document",
		header: t("reviews.table.document"),
		cell: () => ({ type: "custom" }),
	},
	{
		key: "assignee",
		header: t("reviews.table.reviewer"),
		width: "200px",
		cell: (r) => {
			const first = r.assignees[0];
			const extra = r.assignees.length - 1;
			return {
				type: "avatar" as const,
				name: first
					? extra > 0
						? `${personLabel(first)} +${extra}`
						: personLabel(first)
					: "—",
				src: first ? resolveAvatarUrl(first.avatarUrl) : undefined,
				size: "sm" as const,
			};
		},
	},
	{
		key: "assigned",
		header: t("reviews.table.assigned"),
		width: "150px",
		cell: (r) => ({
			type: "text",
			value: relativeTime(r.createdAt),
			muted: true,
		}),
	},
	{
		key: "status",
		header: t("reviews.table.status"),
		width: "150px",
		cell: () => ({ type: "custom" }),
	},
]);

function chooseStatus(status: "all" | ReviewStatus) {
	statusFilter.value = status;
	statusOpen.value = false;
}

// The table emits `load-more` as the viewport nears the end; only fetch when
// there's another page and one isn't already in flight.
function handleLoadMore() {
	if (hasMore.value && !isLoadingMore.value) loadMore();
}

// Open the review's detail page.
function openReview(review: WorkspaceReview) {
	navigateTo(wLink(`/reviews/${review.id}`));
}
</script>

<template>
  <!-- Bare full-width table, filling the remaining height. -->
  <div class="relative min-h-0 flex-1">
    <VirtualTable
      :rows="rows"
      :loading="isLoading || (waitingOnAccount && !accountFailed)"
      :active-filter-count="Number(statusFilter !== 'all') + Number(assignee !== 'all')"
      @reset-filters="statusFilter = 'all'; assignee = 'all'"
      :columns="columns"
      :empty="accountFailed
        ? {
          icon: CircleAlert,
          title: t('reviews.errors.accountFailed'),
          description: getErrorMessage(accountError, t('common.errors.tryAgain')),
        }
        : {
          icon: ClipboardCheck,
          title: t('reviews.empty.title'),
          description: t('reviews.empty.hint'),
        }"
      @load-more="handleLoadMore"
      @row-dblclick="openReview"
    >
      <template #toolbar-filters>
        <Popover v-model:open="statusOpen">
          <PopoverTrigger as-child>
            <Button variant="outline" size="sm" class="w-64 max-w-full shrink-0 justify-between gap-2" :aria-label="t('reviews.filter.status')">
              <span class="min-w-0 truncate">{{ statusFilter === "all" ? t("reviews.filter.allStatuses") : t(`reviews.status.${statusFilter}`) }}</span>
              <ChevronDown :size="14" class="shrink-0 text-muted-foreground" />
            </Button>
          </PopoverTrigger>
          <PopoverContent class="w-64 p-0" align="start">
            <Command>
              <CommandInput :placeholder="t('reviews.filter.searchStatuses')" />
              <CommandList>
                <CommandEmpty>{{ t("reviews.filter.noStatuses") }}</CommandEmpty>
                <CommandGroup>
                  <CommandItem :value="t('reviews.filter.allStatuses')" @select="chooseStatus('all')">
                    <span class="flex-1">{{ t("reviews.filter.allStatuses") }}</span>
                    <Check v-if="statusFilter === 'all'" :size="14" />
                  </CommandItem>
                  <CommandItem v-for="status in REVIEW_STATUSES" :key="status" :value="t(`reviews.status.${status}`)" @select="chooseStatus(status)">
                    <span class="flex-1">{{ t(`reviews.status.${status}`) }}</span>
                    <Check v-if="statusFilter === status" :size="14" />
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <ReviewAssigneeFilter v-model="assignee" />
      </template>
      <template v-if="accountFailed" #empty-action>
        <Button variant="outline" size="sm" @click="refreshAccount()">
          {{ t("error.actions.retry") }}
        </Button>
      </template>
      <!-- Document + review purpose, opening the document in the studio. -->
      <template #cell-document="{ row }">
        <div class="flex min-w-0 items-center gap-2">
          <FileText :size="16" class="shrink-0 text-muted-foreground" />
          <button
            type="button"
            class="truncate text-left text-sm font-medium text-foreground hover:underline"
            @click.stop="openReview(row)"
          >
            {{ row.displayName }}
          </button>
        </div>
      </template>

      <template #cell-status="{ row }">
        <ReviewStatusControl :status="row.reviewStatus" readonly />
      </template>
    </VirtualTable>
  </div>
</template>
