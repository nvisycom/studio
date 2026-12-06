<script setup lang="ts">
import { Skeleton } from "#console/components/ui/skeleton";

/**
 * A strip of headline numbers (`MetricBlock`s), two to a row below `lg` and
 * four above, with hairlines between them however they wrap. While `loading`,
 * placeholders stand in for four of them.
 */
defineProps<{ loading?: boolean }>();
</script>

<template>
  <!-- Every block draws its right and bottom hairline; the grid overhangs its
       clip by a pixel, so the outer edges' lines fall away and only the ones
       between blocks show. -->
  <div class="overflow-hidden border-b border-border/60">
    <div
      class="-mr-px -mb-px grid grid-cols-2 lg:grid-cols-4 [&>*]:border-r [&>*]:border-b [&>*]:border-border/60"
    >
      <template v-if="loading">
        <div v-for="i in 4" :key="i" class="px-5 py-4">
          <Skeleton class="h-[60px]" />
        </div>
      </template>
      <slot v-else />
    </div>
  </div>
</template>
