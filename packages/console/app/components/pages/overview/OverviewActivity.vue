<script setup lang="ts">
import { ActivityIcon } from "#console/components/shared";
import { activityContent, activityIcon } from "#console/utils/activities";
import { personLabel } from "#console/utils/naming";
import OverviewList from "./OverviewList.vue";

/**
 * What happened in the workspace lately, newest first. Server data, so the
 * overview mounts it only for a server workspace.
 */
const { t } = useI18n();
const { wLink } = useWorkspaceLink();
const { relativeTime } = useRelativeTime();

const SHOWN = 6;

const { activities, isLoading, error, refresh } = useActivities({
	pageSize: 8,
});

// Activities whose payload didn't decode carry no localizable copy, so they're
// dropped; a few extra are fetched so the list still fills.
const recent = computed(() =>
	(activities.value ?? [])
		.flatMap((activity) => {
			if (!activity.payload) return [];
			const content = activityContent(activity.payload);
			return [
				{
					id: activity.id,
					icon: activityIcon(content.category),
					action: content.action,
					text: t(content.messageKey, content.params),
					performedBy: activity.performedBy,
					createdAt: activity.createdAt,
				},
			];
		})
		.slice(0, SHOWN),
);
</script>

<template>
  <OverviewList
    :title="t('overview.activity.title')"
    :view-all-to="wLink('/analytics/logs')"
    :is-empty="!recent.length"
    :is-loading="isLoading && !activities?.length"
    :error="error"
    @retry="refresh()"
    :empty-text="t('overview.activity.empty')"
  >
    <li v-for="activity in recent" :key="activity.id" class="flex gap-3 px-4 py-2.5">
      <ActivityIcon :icon="activity.icon" :action="activity.action" />
      <div class="min-w-0 flex-1">
        <p class="line-clamp-2 text-foreground">
          {{ activity.text }}
        </p>
        <p class="mt-0.5 truncate text-xs text-muted-foreground">
          {{ personLabel(activity.performedBy) }} ·
          {{ relativeTime(activity.createdAt) }}
        </p>
      </div>
    </li>
  </OverviewList>
</template>
