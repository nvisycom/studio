<script setup lang="ts">
import { defineAsyncComponent } from "vue";
import { Skeleton } from "#console/components/ui/skeleton";
import type { TrendPoint } from "./TrendChart.vue";

/**
 * Lazy wrapper around {@link TrendChart}. The chart pulls in @unovis and the d3
 * tree; loading it as its own chunk lets the page paint immediately while the
 * chart streams in behind a skeleton.
 */
const TrendChart = defineAsyncComponent(() => import("./TrendChart.vue"));

defineProps<{
	points: TrendPoint[];
	kind: "bar" | "line";
	label: string;
	format: (value: number) => string;
	tickLabel: (start: Date) => string;
	bucketLabel: (start: Date) => string;
}>();
</script>

<template>
  <Suspense>
    <TrendChart
      :points="points"
      :kind="kind"
      :label="label"
      :format="format"
      :tick-label="tickLabel"
      :bucket-label="bucketLabel"
    />
    <template #fallback>
      <Skeleton class="h-[240px] w-full" />
    </template>
  </Suspense>
</template>
