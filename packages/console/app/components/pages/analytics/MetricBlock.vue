<script setup lang="ts">
import type { Delta } from "#console/utils/analytics";

/**
 * One headline number: a label, the value, its change against the previous
 * period, and a sparkline of the period. Selectable (it drives a chart), a link
 * (it opens the list behind the number), or static. In a narrow column the
 * sparkline hides and the change wraps under the value, so the value keeps
 * its room.
 */
const props = defineProps<{
	label: string;
	value: string;
	/** Secondary line under the value, e.g. "12 files" or "p95 4.2s". */
	sub?: string;
	delta?: Delta;
	/** The period's values, oldest first; null marks a gap. */
	spark?: (number | null)[];
	/** Highlights the block as the one driving the chart. */
	active?: boolean;
	/** Makes the block a button that emits `select`. */
	selectable?: boolean;
	/** Makes the block a link. */
	to?: string;
}>();

defineEmits<{ select: [] }>();

const SPARK_W = 72;
const SPARK_H = 24;

// The sparkline as SVG path segments, broken at gaps, scaled to the period's
// own range so a quiet metric still shows its shape. Nothing to draw when the
// period has fewer than two values or is flat at zero.
const sparkPath = computed(() => {
	const values = props.spark ?? [];
	const defined = values.filter((v): v is number => v !== null);
	if (values.length < 2 || !defined.some((v) => v > 0)) return "";
	const max = Math.max(...defined);
	const min = Math.min(0, ...defined);
	const span = max - min || 1;
	const step = SPARK_W / (values.length - 1);
	let path = "";
	let pen = false;
	values.forEach((v, i) => {
		if (v === null) {
			pen = false;
			return;
		}
		const x = (i * step).toFixed(1);
		const y = (SPARK_H - 2 - ((v - min) / span) * (SPARK_H - 4)).toFixed(1);
		path += `${pen ? "L" : "M"}${x} ${y} `;
		pen = true;
	});
	return path.trim();
});

const DELTA_CLASS = {
	good: "text-emerald-600 dark:text-emerald-400",
	bad: "text-destructive",
	neutral: "text-muted-foreground",
} as const;

const tag = computed(() =>
	props.to ? resolveComponent("NuxtLink") : props.selectable ? "button" : "div",
);
</script>

<template>
  <component
    :is="tag"
    :to="to"
    :type="selectable && !to ? 'button' : undefined"
    :aria-pressed="selectable && !to ? active : undefined"
    class="group @container relative flex min-w-0 flex-col gap-1 px-5 py-4 text-left"
    :class="[
      active && 'bg-muted/40 shadow-[inset_0_-2px_0_var(--foreground)]',
      (selectable || to) && !active && 'hover:bg-muted/30',
    ]"
    @click="selectable && !to ? $emit('select') : undefined"
  >
    <span class="truncate text-xs font-medium text-muted-foreground">
      {{ label }}
    </span>
    <div class="flex items-end justify-between gap-3">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span
          class="truncate text-2xl font-semibold leading-tight tabular-nums text-foreground"
        >
          {{ value }}
        </span>
        <span
          v-if="delta"
          class="shrink-0 text-xs font-medium tabular-nums"
          :class="DELTA_CLASS[delta.tone]"
        >
          {{ delta.text }}
        </span>
      </div>
      <svg
        v-if="sparkPath"
        :width="SPARK_W"
        :height="SPARK_H"
        :viewBox="`0 0 ${SPARK_W} ${SPARK_H}`"
        class="hidden shrink-0 overflow-visible @min-[13rem]:block"
        aria-hidden="true"
      >
        <path
          :d="sparkPath"
          fill="none"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          :class="active ? 'stroke-foreground' : 'stroke-muted-foreground/60'"
        />
      </svg>
    </div>
    <span v-if="sub" class="truncate text-xs text-muted-foreground">
      {{ sub }}
    </span>
  </component>
</template>
