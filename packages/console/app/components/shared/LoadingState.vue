<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { Loader2 } from "@lucide/vue";
import { cn } from "#console/utils/shadcn";

/**
 * The shared loading state: a spinner in the same box as `EmptyState`, so a
 * view that loads and then turns out empty keeps its centre where it was.
 */
const props = defineProps<{
	/** Smaller variant for a narrow panel (e.g. the studio inspector). */
	compact?: boolean;
	class?: HTMLAttributes["class"];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    role="status"
    :class="
      cn(
        'flex h-full flex-col items-center justify-center text-muted-foreground',
        compact ? 'p-6' : 'min-h-[240px] pt-12 pb-24',
        props.class,
      )
    "
  >
    <Loader2 :size="22" class="animate-spin" />
    <span class="sr-only">{{ t("common.loading") }}</span>
  </div>
</template>
