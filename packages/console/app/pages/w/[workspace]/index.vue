<script setup lang="ts">
import {
	WithWorkspace,
	WithoutWorkspace,
} from "#console/components/pages/overview";

useHead({ title: "Overview" });

definePageMeta({
	pageCategory: "header.category.overview",
});

// Workspace state
const { currentWorkspaceSlug } = useWorkspaces();
const hasWorkspace = computed(() => !!currentWorkspaceSlug.value);
</script>

<template>
  <!-- The workspace overview runs edge to edge; with no workspace, the
       getting-started view stays centred. -->
  <WithWorkspace v-if="hasWorkspace" />
  <div v-else class="flex flex-1 flex-col p-4 pb-6">
    <div class="mx-auto w-full max-w-6xl">
      <WithoutWorkspace />
    </div>
  </div>
</template>
