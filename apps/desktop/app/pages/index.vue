<script setup lang="ts">
import { AlertTriangle, Loader2 } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import { EmptyState } from "#console/components/shared";
import { WithoutWorkspace } from "#console/components/pages/overview";
import ServerUnreachable from "~/components/ServerUnreachable.vue";

useHead({ title: "Nvisy" });

// At "/" there's no active workspace yet (we're resolving one or onboarding),
// so the workspace chrome would be broken. Render without the dashboard layout.
definePageMeta({
	layout: false,
});

const { t } = useI18n();

// Resolve the active workspace: once the list loads, redirect into the last-used
// (or first) workspace. Users with no workspace see onboarding here instead; a
// list that failed to load says so, naming the server when it isn't answering.
const { workspaces, isLoading, error, refetch, lastWorkspaceSlug } =
	useWorkspaces();

watch(
	workspaces,
	(list) => {
		if (!list || list.length === 0) return; // -> onboarding below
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
  <div class="flex min-h-screen flex-1 items-center justify-center px-4">
    <template v-if="error && !workspaces?.length">
      <ServerUnreachable v-if="isUnreachable(error)" @retry="refetch()" />
      <EmptyState
        v-else
        :icon="AlertTriangle"
        :title="t('common.errors.loadFailed')"
        :description="getErrorMessage(error, t('common.errors.tryAgain'))"
      >
        <Button size="sm" variant="outline" @click="refetch()">
          {{ t("error.actions.retry") }}
        </Button>
      </EmptyState>
    </template>

    <WithoutWorkspace v-else-if="hasNoWorkspace" />

    <Loader2 v-else :size="24" class="animate-spin text-muted-foreground" />
  </div>
</template>
