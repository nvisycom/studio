<script setup lang="ts">
import type { WorkspaceReview } from "@nvisy/sdk/datatypes";
import type { Component } from "vue";
import { ClipboardCheck, MessageSquareWarning } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import OverviewList from "./OverviewList.vue";

/**
 * The reviews that need you: those waiting on your approval (the server
 * filters and counts them), and your own that a reviewer sent back with
 * changes requested. The newest few show; the count is all of them. Server
 * data, so the overview mounts it only for a server workspace.
 */
const { t } = useI18n();
const { wLink } = useWorkspaceLink();
const { relativeTime } = useRelativeTime();
const { accountId } = useAccount();

const SHOWN = 6;

const {
	reviews: awaitingApproval,
	total: awaitingApprovalTotal,
	isLoading: isLoadingAssigned,
	error: assignedError,
	refresh: refreshAssigned,
} = useReviews(
	computed(() =>
		accountId.value
			? { awaitingApprovalBy: accountId.value, limit: 50, includeCount: true }
			: null,
	),
);
const {
	reviews: authored,
	isLoading: isLoadingAuthored,
	error: authoredError,
	refresh: refreshAuthored,
	hasMore: authoredHasMore,
	loadMore: loadMoreAuthored,
	isLoadingMore: isLoadingMoreAuthored,
	loadMoreError: authoredMoreError,
} = useReviews(
	computed(() =>
		accountId.value
			? {
					author: accountId.value,
					reviewStatus: "changes_requested",
					limit: 50,
				}
			: null,
	),
);

// Read every page of your sent-back reviews, so the list covers all of them.
// A page that fails stops the reading; the list shows what it has.
watchEffect(() => {
	if (
		authoredHasMore.value &&
		!isLoadingMoreAuthored.value &&
		!authoredMoreError.value
	)
		loadMoreAuthored().catch(() => {});
});

// Pending until both lists are fully read the first time; later background
// refetches keep showing the last result instead of flashing the skeleton.
const busy = computed(
	() =>
		!accountId.value ||
		isLoadingAssigned.value ||
		isLoadingAuthored.value ||
		(authoredHasMore.value && !authoredMoreError.value),
);
const settled = ref(false);
watch(
	busy,
	(isBusy) => {
		if (!isBusy) settled.value = true;
	},
	{ immediate: true },
);
const isLoading = computed(() => busy.value && !settled.value);

type Reason = "approve" | "changes";
interface Item {
	review: WorkspaceReview;
	reason: Reason;
}

const sentBack = computed(() =>
	authored.value.filter(
		(r) =>
			r.reviewStatus === "changes_requested" && r.author.id === accountId.value,
	),
);

const items = computed<Item[]>(() =>
	[
		...awaitingApproval.value.map((review) => ({
			review,
			reason: "approve" as const,
		})),
		...sentBack.value.map((review) => ({ review, reason: "changes" as const })),
	]
		.sort((a, b) => b.review.updatedAt.localeCompare(a.review.updatedAt))
		.slice(0, SHOWN),
);

const total = computed(
	() =>
		(awaitingApprovalTotal.value ?? awaitingApproval.value.length) +
		sentBack.value.length,
);

// Either list failing to load means the panel can't say what needs you: it
// shows what the other has and offers to load both again.
const loadError = computed(() => assignedError.value ?? authoredError.value);
function retryLoad() {
	refreshAssigned();
	refreshAuthored();
}

const REASON_ICON: Record<Reason, Component> = {
	approve: ClipboardCheck,
	changes: MessageSquareWarning,
};
</script>

<template>
  <OverviewList
    :title="t('overview.attention.title')"
    :count="loadError ? undefined : total"
    :view-all-to="wLink('/reviews')"
    :is-empty="!items.length"
    :is-loading="isLoading"
    :empty-text="t('overview.attention.empty')"
    :error="loadError"
    @retry="retryLoad"
  >
    <li v-for="item in items" :key="item.review.id">
      <NuxtLink
        :to="wLink(`/reviews/${item.review.id}`)"
        class="flex h-10 items-center gap-3 px-4 hover:bg-muted/50"
      >
        <component
          :is="REASON_ICON[item.reason]"
          :size="16"
          class="shrink-0 text-muted-foreground"
        />
        <span class="min-w-0 flex-1 truncate text-foreground">
          {{ item.review.displayName }}
        </span>
        <span class="hidden shrink-0 text-xs text-muted-foreground sm:inline">
          {{ t(`overview.attention.reason.${item.reason}`) }}
        </span>
        <span class="w-16 shrink-0 text-right text-xs text-muted-foreground">
          {{ relativeTime(item.review.updatedAt) }}
        </span>
      </NuxtLink>
    </li>
    <!-- A sent-back page that failed: what's listed is partial, so say so. -->
    <li
      v-if="authoredMoreError"
      class="flex h-10 items-center gap-3 px-4 text-xs text-muted-foreground"
    >
      <span class="min-w-0 flex-1 truncate">{{ t("overview.attention.loadMoreFailed") }}</span>
      <Button variant="ghost" size="sm" @click="loadMoreAuthored().catch(() => {})">
        {{ t("error.actions.retry") }}
      </Button>
    </li>
  </OverviewList>
</template>
