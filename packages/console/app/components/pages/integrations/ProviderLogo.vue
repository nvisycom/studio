<script setup lang="ts">
import { HardDrive } from "@lucide/vue";

/** A service's logo in a small bordered tile; a drive glyph when it has none. */
defineProps<{
	src?: string | null;
	alt?: string;
	/** Greyed out, for a service that can't be used here. */
	dimmed?: boolean;
}>();
</script>

<template>
  <span
    class="flex size-7 shrink-0 items-center justify-center rounded-md border border-border/60 bg-background"
  >
    <img
      v-if="src"
      :src="src"
      :alt="alt ?? ''"
      class="size-4 object-contain"
      :class="dimmed && 'opacity-60 grayscale'"
    />
    <HardDrive v-else :size="14" class="text-muted-foreground" />
  </span>
</template>
