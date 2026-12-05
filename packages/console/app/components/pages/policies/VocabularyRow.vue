<script setup lang="ts">
import { Trash2 } from "@lucide/vue";
import { Button } from "#console/components/ui/button";

/** A row in a vocabulary section: its fields, then remove. */
defineProps<{ readonly?: boolean }>();
defineEmits<{ remove: [] }>();

const { t } = useI18n();
</script>

<template>
  <div class="flex items-start gap-3 py-2 pr-1.5 pl-3">
    <slot />
    <Button
      v-if="!readonly"
      variant="ghost"
      size="icon"
      class="shrink-0 text-muted-foreground hover:text-destructive"
      :aria-label="t('common.remove')"
      @click="$emit('remove')"
    >
      <Trash2 :size="14" />
    </Button>
  </div>
</template>
