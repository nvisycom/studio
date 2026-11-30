<script setup lang="ts">
import {
	Check,
	ClipboardCheck,
	Clock,
	EyeOff,
	FileText,
	Link2,
	Loader2,
	Mail,
	MessageSquareWarning,
	ScanSearch,
	Settings2,
	ShieldCheck,
	Users,
	Webhook as WebhookIcon,
	X,
} from "@lucide/vue";
import type { DetectionStatus, WorkspaceReview } from "@nvisy/sdk/datatypes";
import type { Component } from "vue";
import { EntityAvatar } from "#console/components/avatar";
import MetricBlock from "#console/components/pages/analytics/MetricBlock.vue";
import { ActivityIcon } from "#console/components/shared";
import { Skeleton } from "#console/components/ui/skeleton";
import { activityContent } from "#console/utils/activities";
import { relativeDelta } from "#console/utils/analytics";
import { getFileIcon, getFileIconForExtension } from "#console/utils/file";
import { personLabel } from "#console/utils/naming";
import OverviewList from "./OverviewList.vue";

/**
 * The workspace home: what needs you, then what happened. A metric strip of
 * headline numbers (each opening the list behind it), the reviews waiting on
 * you, recent detections and documents, and the activity feed.
 *
 * A local (folder) workspace has no server analytics, reviews, or activity, so
 * it shows only its detections and documents.
 */
const { t } = useI18n();
const { wLink } = useWorkspaceLink();
const { relativeTime } = useRelativeTime();
const { resolveAvatarUrl } = useAvatarUrl();
const { currentWorkspaceIsLocal: isLocal } = useWorkspaces();
const { accountId } = useAccount();

const { analytics, isLoading: isLoadingAnalytics } = useAnalytics();
const trend = useDetectionTrend("30d");
const { documents, isLoading: isLoadingDocuments } = useDocuments({
	pageSize: 5,
});
const { detections, isLoading: isLoadingDetections } = useDetections();
const { activities, isLoading: isLoadingActivities } = useActivities({
	pageSize: 8,
});

// ── Needs your attention ────────────────────────────────────────────────────
// Reviews assigned to you that still need your approval, and your own reviews
// a reviewer sent back with changes requested.
const {
	reviews: assigned,
	isLoading: isLoadingAssigned,
	hasMore: assignedHasMore,
	loadMore: loadMoreAssigned,
	isLoadingMore: isLoadingMoreAssigned,
} = useReviews(
	computed(() =>
		accountId.value ? { assignee: accountId.value, limit: 50 } : undefined,
	),
);
const {
	reviews: authored,
	isLoading: isLoadingAuthored,
	hasMore: authoredHasMore,
	loadMore: loadMoreAuthored,
	isLoadingMore: isLoadingMoreAuthored,
} = useReviews(
	computed(() =>
		accountId.value
			? {
					author: accountId.value,
					reviewStatus: "changes_requested",
					limit: 50,
				}
			: undefined,
	),
);

// The list can't filter "awaiting my approval" server-side, so read every page:
// the count and the empty state must cover all of them, not just the first.
watchEffect(() => {
	if (assignedHasMore.value && !isLoadingMoreAssigned.value) loadMoreAssigned();
	if (authoredHasMore.value && !isLoadingMoreAuthored.value) loadMoreAuthored();
});

// Pending until both lists are fully read the first time; later background
// refetches keep showing the last result instead of flashing the skeleton.
const attentionBusy = computed(
	() =>
		!accountId.value ||
		isLoadingAssigned.value ||
		isLoadingAuthored.value ||
		assignedHasMore.value ||
		authoredHasMore.value,
);
const attentionSettled = ref(false);
watch(
	attentionBusy,
	(busy) => {
		if (!busy) attentionSettled.value = true;
	},
	{ immediate: true },
);
const isLoadingAttention = computed(
	() => attentionBusy.value && !attentionSettled.value,
);

type AttentionReason = "approve" | "changes";
interface AttentionItem {
	review: WorkspaceReview;
	reason: AttentionReason;
}

const awaitingApproval = computed(() => {
	const me = accountId.value;
	if (!me) return [];
	return assigned.value.filter(
		(r) =>
			(r.reviewStatus === "in_review" ||
				r.reviewStatus === "partially_approved") &&
			r.assignees.some((a) => a.id === me) &&
			!r.approvals.some((a) => a.accountId === me),
	);
});

const attention = computed<AttentionItem[]>(() => {
	const me = accountId.value;
	if (!me) return [];
	const items: AttentionItem[] = [
		...awaitingApproval.value.map((review) => ({
			review,
			reason: "approve" as const,
		})),
		...authored.value
			.filter(
				(r) => r.reviewStatus === "changes_requested" && r.author.id === me,
			)
			.map((review) => ({ review, reason: "changes" as const })),
	];
	return items
		.sort((a, b) => b.review.updatedAt.localeCompare(a.review.updatedAt))
		.slice(0, 6);
});

const ATTENTION_ICON: Record<AttentionReason, Component> = {
	approve: ClipboardCheck,
	changes: MessageSquareWarning,
};

// ── Metric strip ────────────────────────────────────────────────────────────
// Without a snapshot (the request failed) the numbers are unknown, not zero.
const originalDocuments = computed(() =>
	analytics.value
		? (
				analytics.value.storage.byKind.find((k) => k.kind === "original")
					?.fileCount ?? 0
			).toLocaleString()
		: "—",
);

const isLoadingMetrics = computed(
	() =>
		(isLoadingAnalytics.value && !analytics.value) ||
		(!trend.hasData.value && !trend.error.value),
);

// ── Recent detections, documents, activity ──────────────────────────────────
const recentDetections = computed(() =>
	[...(detections.value ?? [])]
		.sort((a, b) => b.startedAt.localeCompare(a.startedAt))
		.slice(0, 5),
);
const recentDocuments = computed(() => (documents.value ?? []).slice(0, 5));

// Restrained status color: failure is destructive, complete reads as
// foreground, everything in between stays muted.
const DETECTION_STATUS_ICON: Record<
	DetectionStatus,
	{ icon: Component; class: string; spin?: boolean }
> = {
	pending: { icon: Clock, class: "text-muted-foreground" },
	executing: { icon: Loader2, class: "text-muted-foreground", spin: true },
	complete: { icon: Check, class: "text-foreground" },
	failed: { icon: X, class: "text-destructive" },
};

const ACTIVITY_ICON: Record<string, Component> = {
	workspace: Settings2,
	member: Users,
	invite: Mail,
	connection: Link2,
	webhook: WebhookIcon,
	file: FileText,
	detection: ScanSearch,
	redaction: EyeOff,
	policy: ShieldCheck,
	provider: Settings2,
	review: ClipboardCheck,
};

// Activities whose payload didn't decode carry no localizable copy, so they're
// dropped; a few extra are fetched so the list still fills.
const recentActivities = computed(() =>
	(activities.value ?? [])
		.flatMap((activity) => {
			if (!activity.payload) return [];
			const c = activityContent(activity.payload);
			return [
				{
					id: activity.id,
					icon: ACTIVITY_ICON[c.category] ?? Settings2,
					action: c.action,
					text: t(c.messageKey, c.params),
					performedBy: activity.performedBy,
					createdAt: activity.createdAt,
				},
			];
		})
		.slice(0, 6),
);
</script>

<template>
  <div class="flex w-full flex-1 flex-col gap-5">
    <!-- Headline numbers; each opens the list behind it. -->
    <div v-if="!isLocal" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <template v-if="isLoadingMetrics">
        <Skeleton v-for="i in 4" :key="i" class="h-[92px] rounded-xl" />
      </template>
      <template v-else>
        <MetricBlock
          :label="t('overview.metrics.detections')"
          :value="
            trend.hasData.value
              ? trend.current.value.detections.toLocaleString()
              : '—'
          "
          :delta="
            relativeDelta(
              trend.current.value.detections,
              trend.previous.value.detections,
              null,
            )
          "
          :spark="trend.buckets.value.map((b) => b.detections)"
          :to="wLink('/analytics')"
        />
        <MetricBlock
          :label="t('overview.metrics.awaitingReview')"
          :value="awaitingApproval.length.toLocaleString()"
          :sub="t('overview.metrics.awaitingReviewSub')"
          :to="wLink('/reviews')"
        />
        <MetricBlock
          :label="t('overview.metrics.documents')"
          :value="originalDocuments"
          :to="wLink('/documents')"
        />
        <MetricBlock
          :label="t('overview.metrics.storage')"
          :value="analytics ? formatFileSize(analytics.storage.totalBytes) : '—'"
          :sub="
            analytics
              ? t('overview.metrics.files', {
                  count: analytics.storage.fileCount,
                })
              : undefined
          "
          :to="wLink('/analytics')"
        />
      </template>
    </div>

    <div class="grid items-start gap-5" :class="!isLocal && 'lg:grid-cols-3'">
      <div class="flex flex-col gap-5" :class="!isLocal && 'lg:col-span-2'">
        <!-- Reviews waiting on you. -->
        <OverviewList
          v-if="!isLocal"
          :title="t('overview.attention.title')"
          :count="attention.length"
          :view-all-to="wLink('/reviews')"
          :is-empty="!attention.length"
          :is-loading="isLoadingAttention"
          :empty-text="t('overview.attention.empty')"
        >
          <li v-for="item in attention" :key="item.review.id">
            <NuxtLink
              :to="wLink(`/reviews/${item.review.id}`)"
              class="flex h-11 items-center gap-3 px-4 text-sm transition-colors hover:bg-muted/30"
            >
              <component
                :is="ATTENTION_ICON[item.reason]"
                :size="16"
                class="shrink-0 text-muted-foreground"
              />
              <span class="min-w-0 flex-1 truncate text-foreground">
                {{ item.review.displayName }}
              </span>
              <span class="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                {{ t(`overview.attention.reason.${item.reason}`) }}
              </span>
              <span
                class="w-16 shrink-0 text-right text-xs text-muted-foreground"
              >
                {{ relativeTime(item.review.updatedAt) }}
              </span>
            </NuxtLink>
          </li>
        </OverviewList>

        <OverviewList
          :title="t('overview.recentDetections.title')"
          :view-all-to="wLink('/detections')"
          :is-empty="!recentDetections.length"
          :is-loading="isLoadingDetections && !detections?.length"
          :empty-text="t('overview.recentDetections.empty')"
          :empty-action="{
            label: t('overview.recentDetections.action'),
            to: wLink('/studio'),
          }"
        >
          <li v-for="detection in recentDetections" :key="detection.id">
            <NuxtLink
              :to="wLink('/detections')"
              class="flex h-11 items-center gap-3 px-4 text-sm transition-colors hover:bg-muted/30"
            >
              <component
                :is="DETECTION_STATUS_ICON[detection.status].icon"
                :size="16"
                :title="t(`detections.detectionStatus.${detection.status}`)"
                class="shrink-0"
                :class="[
                  DETECTION_STATUS_ICON[detection.status].class,
                  DETECTION_STATUS_ICON[detection.status].spin && 'animate-spin',
                ]"
              />
              <component
                :is="
                  getFileIcon(
                    detection.inputDocumentName || detection.inputDocumentId,
                  )
                "
                :size="14"
                class="shrink-0 text-muted-foreground"
              />
              <span class="min-w-0 flex-1 truncate text-foreground">
                {{ detection.inputDocumentName || detection.inputDocumentId }}
              </span>
              <EntityAvatar
                v-if="!isLocal"
                size="sm"
                class="shrink-0"
                :name="personLabel(detection.triggeredBy)"
                :src="resolveAvatarUrl(detection.triggeredBy.avatarUrl)"
              />
              <span
                class="w-16 shrink-0 text-right text-xs text-muted-foreground"
              >
                {{ relativeTime(detection.startedAt) }}
              </span>
            </NuxtLink>
          </li>
        </OverviewList>

        <OverviewList
          :title="t('overview.recentDocuments.title')"
          :view-all-to="wLink('/documents')"
          :is-empty="!recentDocuments.length"
          :is-loading="isLoadingDocuments && !recentDocuments.length"
          :empty-text="t('overview.recentDocuments.empty')"
          :empty-action="{
            label: t('overview.recentDocuments.action'),
            to: wLink('/documents'),
          }"
        >
          <li v-for="file in recentDocuments" :key="file.id">
            <NuxtLink
              :to="wLink('/documents')"
              class="flex h-11 items-center gap-3 px-4 text-sm transition-colors hover:bg-muted/30"
            >
              <component
                :is="getFileIconForExtension(file.extension)"
                :size="16"
                class="shrink-0 text-muted-foreground"
              />
              <span class="min-w-0 flex-1 truncate text-foreground">
                {{ file.displayName }}
              </span>
              <EntityAvatar
                v-if="!isLocal"
                size="sm"
                class="shrink-0"
                :name="personLabel(file.uploadedBy)"
                :src="resolveAvatarUrl(file.uploadedBy.avatarUrl)"
              />
              <span
                class="w-16 shrink-0 text-right text-xs text-muted-foreground"
              >
                {{ relativeTime(file.createdAt) }}
              </span>
            </NuxtLink>
          </li>
        </OverviewList>
      </div>

      <!-- What happened in the workspace. -->
      <OverviewList
        v-if="!isLocal"
        :title="t('overview.activity.title')"
        :view-all-to="wLink('/analytics/logs')"
        :is-empty="!recentActivities.length"
        :is-loading="isLoadingActivities && !activities?.length"
        :empty-text="t('overview.activity.empty')"
      >
        <li
          v-for="activity in recentActivities"
          :key="activity.id"
          class="flex gap-3 px-4 py-3"
        >
          <ActivityIcon :icon="activity.icon" :action="activity.action" />
          <div class="min-w-0 flex-1">
            <p class="line-clamp-2 text-sm text-foreground">
              {{ activity.text }}
            </p>
            <p class="mt-0.5 truncate text-xs text-muted-foreground">
              {{ personLabel(activity.performedBy) }} ·
              {{ relativeTime(activity.createdAt) }}
            </p>
          </div>
        </li>
      </OverviewList>
    </div>
  </div>
</template>
