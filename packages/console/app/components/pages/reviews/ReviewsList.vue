<script setup lang="ts">
import { ClipboardCheck, FileText } from "@lucide/vue";
import type { ReviewStatus, WorkspaceReview } from "@nvisy/sdk/datatypes";
import type { VirtualColumn } from "#console/components/ui/virtual-table";
import {
	FilterOptions,
	FilterSeparator,
	VirtualTable,
} from "#console/components/ui/virtual-table";
import { Button } from "#console/components/ui/button";
import { HeaderSocket, HeaderTabs } from "#console/components/layout/header";
import ReviewAssigneeFilter from "./ReviewAssigneeFilter.vue";
import { personLabel } from "#console/utils/naming";
import ReviewStatusControl from "./ReviewStatusControl.vue";
import { REVIEW_STATUSES } from "#console/utils/reviews";

/** Workspace reviews, filtered by status and optionally by assignee. */
const { t } = useI18n();
const { wLink } = useWorkspaceLink();
const { resolveAvatarUrl } = useAvatarUrl();
const { relativeTime } = useRelativeTime();

const statusFilter = ref<"all" | ReviewStatus>("all");

// The assignee filter lives in the URL (`?assignee=`), so a link or a reload
// keeps it. Choosing yourself writes "me", so a link to your own reviews works
// for whoever opens it.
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

// The header's tabs: every review, or the ones assigned to you, with how many
// of yours wait on your approval. Assigned to you is the `?assignee=me` filter,
// so the Filter menu counts only an assignee other than you.
const scope = computed<"all" | "mine">({
	get: () => (assigneeParam.value === "me" ? "mine" : "all"),
	set: (chosen) => {
		router.replace({
			query: { ...route.query, assignee: chosen === "mine" ? "me" : undefined },
		});
	},
});
const { total: awaitingMe } = useReviews(
	computed(() =>
		accountId.value
			? { awaitingApprovalBy: accountId.value, limit: 1, includeCount: true }
			: null,
	),
);
const otherAssignee = computed(
	() => assignee.value !== "all" && scope.value !== "mine",
);
function resetFilters() {
	statusFilter.value = "all";
	if (otherAssignee.value) assignee.value = "all";
}

// Your reviews can't be filtered without your account id: the list waits for it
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

const { reviews, loadMore, isLoading, error, refresh } = useReviews(query);

// A failure to load your account (for your reviews) or the list itself.
const loadError = computed(() =>
	accountFailed.value ? accountError.value : error.value,
);
function retry() {
	if (accountFailed.value) refreshAccount();
	else refresh();
}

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

// The table emits `load-more` as the viewport nears the end. A page that fails
// is tried again on the next one.
function handleLoadMore() {
	loadMore().catch(() => {});
}

// Open the review's detail page.
function openReview(review: WorkspaceReview) {
	navigateTo(wLink(`/reviews/${review.id}`));
}
</script>

<template>
  <HeaderSocket>
    <HeaderTabs
      v-model="scope"
      :label="t('reviews.title')"
      :tabs="[
        { value: 'all', label: t('reviews.scope.all') },
        { value: 'mine', label: t('reviews.scope.mine'), count: awaitingMe || undefined },
      ]"
    />
  </HeaderSocket>
  <!-- Bare full-width table, filling the remaining height. -->
  <div class="relative min-h-0 flex-1">
    <VirtualTable
      :rows="rows"
      :loading="isLoading || (waitingOnAccount && !accountFailed)"
      :active-filter-count="Number(statusFilter !== 'all') + Number(otherAssignee)"
      @reset-filters="resetFilters"
      :columns="columns"
      :empty="{
        icon: ClipboardCheck,
        title: scope === 'mine' ? t('reviews.empty.mine') : t('reviews.empty.title'),
      }"
      :error="loadError"
      @retry="retry"
      @load-more="handleLoadMore"
      @row-dblclick="openReview"
    >
      <template #toolbar-filters>
        <FilterOptions
          v-model="statusFilter"
          :label="t('reviews.filter.status')"
          :options="[
            { value: 'all', label: t('reviews.filter.allStatuses') },
            ...REVIEW_STATUSES.map((status) => ({ value: status, label: t(`reviews.status.${status}`) })),
          ]"
        />
        <FilterSeparator />
        <ReviewAssigneeFilter v-model="assignee" />
      </template>
      <template v-if="scope === 'all'" #empty-action>
        <Button as-child size="sm">
          <NuxtLink :to="wLink('/documents')">{{ t("reviews.empty.action") }}</NuxtLink>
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
