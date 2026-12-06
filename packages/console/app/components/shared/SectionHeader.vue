<script setup lang="ts">
/**
 * The shaded header row of an edge-to-edge section (Overview, Analytics): its
 * title, an optional count, and an aside on the right such as "View all" or a
 * caption.
 */
defineProps<{
	title: string;
	count?: number;
}>();
</script>

<template>
  <header
    class="flex h-9 items-center justify-between gap-3 border-b border-border/60 bg-muted/40 px-4 text-[13px]"
  >
    <h3 class="flex min-w-0 items-center gap-2 font-medium text-foreground">
      <span class="truncate">{{ title }}</span>
      <span v-if="count" class="font-normal tabular-nums text-muted-foreground">
        {{ count }}
      </span>
    </h3>
    <slot />
  </header>
</template>
