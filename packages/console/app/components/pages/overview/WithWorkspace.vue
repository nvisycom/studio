<script setup lang="ts">
import type { DetectionStatus } from "@nvisy/sdk/datatypes";
import type { Component } from "vue";
import { Check, Clock, Loader2, X } from "@lucide/vue";
import { EntityAvatar } from "#console/components/avatar";
import { getFileIcon, getFileIconForExtension } from "#console/utils/file";
import { personLabel } from "#console/utils/naming";
import OverviewActivity from "./OverviewActivity.vue";
import OverviewAttention from "./OverviewAttention.vue";
import OverviewList from "./OverviewList.vue";
import OverviewMetrics from "./OverviewMetrics.vue";

/**
 * The workspace home: what needs you, then what happened. A metric strip of
 * headline numbers (each opening the list behind it), the reviews waiting on
 * you, recent detections and documents, and the activity feed.
 *
 * A local (folder) workspace has no server analytics, reviews, or activity, so
 * those sections aren't mounted and it shows only its detections and
 * documents.
 */
const { t } = useI18n();
const { wLink } = useWorkspaceLink();
const { relativeTime } = useRelativeTime();
const { resolveAvatarUrl } = useAvatarUrl();
const { currentWorkspaceIsLocal: isLocal } = useWorkspaces();

const {
	documents,
	isLoading: isLoadingDocuments,
	error: documentsError,
	refresh: refreshDocuments,
} = useDocuments({
	pageSize: 5,
});
const {
	detections,
	isLoading: isLoadingDetections,
	error: detectionsError,
	refresh: refreshDetections,
} = useDetections();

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
</script>

<template>
  <div class="flex w-full flex-1 flex-col">
    <!-- Headline numbers as one strip; each opens the list behind it. -->
    <OverviewMetrics v-if="!isLocal" />

    <div class="flex flex-1 flex-col lg:flex-row">
      <div class="flex min-w-0 flex-1 flex-col">
        <!-- Reviews waiting on you. -->
        <OverviewAttention v-if="!isLocal" />

        <OverviewList
          :title="t('overview.recentDetections.title')"
          :view-all-to="wLink('/detections')"
          :is-empty="!recentDetections.length"
          :is-loading="isLoadingDetections && !detections?.length"
          :error="detectionsError"
          @retry="refreshDetections()"
          :empty-text="t('overview.recentDetections.empty')"
          :empty-action="{
            label: t('overview.recentDetections.action'),
            to: wLink('/studio'),
          }"
        >
          <li v-for="detection in recentDetections" :key="detection.id">
            <NuxtLink
              :to="wLink('/detections')"
              class="flex h-10 items-center gap-3 px-4 hover:bg-muted/50"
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
          :error="documentsError"
          @retry="refreshDocuments()"
          :empty-text="t('overview.recentDocuments.empty')"
          :empty-action="{
            label: t('overview.recentDocuments.action'),
            to: wLink('/documents'),
          }"
        >
          <li v-for="file in recentDocuments" :key="file.id">
            <NuxtLink
              :to="wLink('/documents')"
              class="flex h-10 items-center gap-3 px-4 hover:bg-muted/50"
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

      <!-- What happened in the workspace, in a panel beside the lists. -->
      <OverviewActivity
        v-if="!isLocal"
        class="shrink-0 border-border/60 lg:w-80 lg:border-l"
      />
    </div>
  </div>
</template>
