<script setup lang="ts">
import { AlertTriangle, Loader2 } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import { EmptyState } from "#console/components/shared";
import { WithoutWorkspace } from "#console/components/pages/overview";

useHead({ title: "Nvisy" });

// "/" has no active workspace yet: it resolves one, or onboards a user with
// none, so it uses the plain frame rather than the workspace chrome.
definePageMeta({
	layout: "plain",
});

const { t } = useI18n();

// Once the list loads, go into the last-used (or first) workspace. A user with
// none gets the onboarding here; a list that failed to load says so.
const { workspaces, isLoading, error, refetch, lastWorkspaceSlug } =
	useWorkspaces();

watch(
	workspaces,
	(list) => {
		if (!list || list.length === 0) return;
		const target =
			list.find((w) => w.handle === lastWorkspaceSlug.value) ?? list[0];
		if (target) navigateTo(`/w/${target.handle}`, { replace: true });
	},
	{ immediate: true },
);

const hasNoWorkspace = computed(
	() =>
		!isLoading.value && !error.value && (workspaces.value?.length ?? 0) === 0,
);
</script>

<template>
  <div class="flex flex-1 items-center justify-center px-4">
    <EmptyState
      v-if="error && !workspaces?.length"
      :icon="AlertTriangle"
      :title="t('common.errors.loadFailed')"
      :description="getErrorMessage(error, t('common.errors.tryAgain'))"
    >
      <Button size="sm" variant="outline" @click="refetch()">
        {{ t("error.actions.retry") }}
      </Button>
    </EmptyState>

    <WithoutWorkspace v-else-if="hasNoWorkspace" />

    <Loader2 v-else :size="24" class="animate-spin text-muted-foreground" />
  </div>
</template>
