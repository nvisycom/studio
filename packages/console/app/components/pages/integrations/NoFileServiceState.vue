<script setup lang="ts">
import { Plug } from "@lucide/vue";
import { EmptyState } from "#console/components/shared";
import { Button } from "#console/components/ui/button";

/**
 * What the import and export dialogs show with no file service connected:
 * why there's nothing to pick, and the way to connect one.
 */
defineProps<{ title: string; description: string }>();
defineEmits<{ leave: [] }>();

const { t } = useI18n();
const { wLink } = useWorkspaceLink();
</script>

<template>
  <EmptyState
    compact
    class="pt-0"
    :icon="Plug"
    :title="title"
    :description="description"
  >
    <Button as-child variant="outline" size="sm" @click="$emit('leave')">
      <NuxtLink :to="wLink('/integrations/explore')">
        {{ t("connections.dialogs.connectFileService") }}
      </NuxtLink>
    </Button>
  </EmptyState>
</template>
