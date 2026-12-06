<script setup lang="ts">
import MetricBlock from "#console/components/pages/analytics/MetricBlock.vue";
import MetricStrip from "#console/components/pages/analytics/MetricStrip.vue";
import { relativeDelta } from "#console/utils/analytics";

/**
 * The overview's headline numbers, each opening the list behind it: detections
 * over the last 30 days, reviews awaiting you, documents, and storage. Server
 * data, so the overview mounts it only for a server workspace.
 */
const { t } = useI18n();
const { wLink } = useWorkspaceLink();
const { accountId } = useAccount();

const { analytics, isLoading: isLoadingAnalytics } = useAnalytics();
const trend = useDetectionTrend("30d");

// The same query as the overview's "needs your attention" list, so they share
// one request.
const {
	reviews: awaitingApproval,
	total: awaitingApprovalTotal,
	isLoading: isLoadingAssigned,
} = useReviews(
	computed(() =>
		accountId.value
			? { awaitingApprovalBy: accountId.value, limit: 50, includeCount: true }
			: null,
	),
);

// Without a snapshot (the request failed) the numbers are unknown, not zero.
const originalDocuments = computed(() =>
	analytics.value
		? (
				analytics.value.storage.byKind.find((k) => k.kind === "original")
					?.fileCount ?? 0
			).toLocaleString()
		: "—",
);

// Reviews awaiting your approval, unknown until your own count arrives.
const awaitingReviewValue = computed(() =>
	accountId.value && !isLoadingAssigned.value
		? (
				awaitingApprovalTotal.value ?? awaitingApproval.value.length
			).toLocaleString()
		: "—",
);

const isLoading = computed(
	() =>
		(isLoadingAnalytics.value && !analytics.value) ||
		(!trend.hasData.value && !trend.error.value),
);
</script>

<template>
  <MetricStrip :loading="isLoading">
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
      :value="awaitingReviewValue"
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
  </MetricStrip>
</template>
