<script setup lang="ts">
import {
	VisArea,
	VisAxis,
	VisCrosshair,
	VisLine,
	VisStackedBar,
	VisTooltip,
	VisXYContainer,
} from "@unovis/vue";
import { type ChartConfig, ChartContainer } from "#console/components/ui/chart";

/**
 * The analytics trend chart: one measure over the range's buckets. Counts draw
 * as bars; rates and durations as a line, broken where a bucket has no value
 * (no finished detection), so "no data" never reads as zero.
 */
export interface TrendPoint {
	start: Date;
	value: number | null;
}

const props = defineProps<{
	points: TrendPoint[];
	kind: "bar" | "line";
	/** The measure's name, shown in the tooltip. */
	label: string;
	format: (value: number) => string;
	/** Axis tick label for a bucket start. */
	tickLabel: (start: Date) => string;
	/** Tooltip header for a bucket start. */
	bucketLabel: (start: Date) => string;
}>();

// X is the bucket index, not the date: bars need evenly spaced slots, and a
// month bucket isn't a fixed number of days. The index is stored on the point so
// a segment drawn from a slice keeps its place on the axis.
type Point = TrendPoint & { i: number };
const indexed = computed<Point[]>(() =>
	props.points.map((p, i) => ({ ...p, i })),
);
const x = (d: Point) => d.i;
const y = (d: Point) => d.value ?? undefined;

// The area has no notion of a missing value (it would drop to zero), so it's
// drawn once per unbroken run of values; the line breaks on its own.
const areaSegments = computed(() => {
	const runs: Point[][] = [];
	let run: Point[] = [];
	for (const p of indexed.value) {
		if (p.value === null) {
			if (run.length) runs.push(run);
			run = [];
		} else run.push(p);
	}
	if (run.length) runs.push(run);
	return runs;
});

const maxValue = computed(() =>
	Math.max(0, ...props.points.map((p) => p.value ?? 0)),
);

const yDomain = computed<[number, number]>(() => {
	const max = maxValue.value;
	if (props.kind === "bar")
		return [0, Math.max(1, yTicks.value?.at(-1) ?? max)];
	return [0, max > 0 ? max * 1.15 : 1];
});

// Counts get whole-number ticks only (a "0.4 detections" tick would print as a
// rounded duplicate); about four of them, on a step that reaches the max.
const yTicks = computed<number[] | undefined>(() => {
	if (props.kind !== "bar") return undefined;
	const step = Math.max(1, Math.ceil(maxValue.value / 4));
	const top = Math.max(step, Math.ceil(maxValue.value / step) * step);
	const ticks: number[] = [];
	for (let v = 0; v <= top; v += step) ticks.push(v);
	return ticks;
});

// Thin out x labels so they never collide: roughly eight across the axis.
const tickValues = computed(() => {
	const n = props.points.length;
	const every = Math.max(1, Math.ceil(n / 8));
	return props.points.map((_p, i) => i).filter((i) => i % every === 0);
});
const tickFormat = (i: number) => {
	const p = props.points[i];
	return p ? props.tickLabel(p.start) : "";
};

const tooltip = (d: Point) => {
	const value = d.value === null ? "—" : props.format(d.value);
	return `<div class="rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
  <div class="text-muted-foreground">${props.bucketLabel(d.start)}</div>
  <div class="mt-0.5 font-medium tabular-nums text-foreground">${props.label}: ${value}</div>
</div>`;
};

const COLOR = "var(--chart-1)";
// The shared chart shell themes the axes and makes unovis's own tooltip box
// transparent, so the template below is the only tooltip card.
const config = computed<ChartConfig>(() => ({
	value: { label: props.label, color: COLOR },
}));
const svgDefs = `
  <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
    <stop offset="5%" stop-color="${COLOR}" stop-opacity="0.35" />
    <stop offset="95%" stop-color="${COLOR}" stop-opacity="0.02" />
  </linearGradient>`;
</script>

<template>
  <ChartContainer
    :config="config"
    :cursor="kind === 'line'"
    class="aspect-auto h-[240px] w-full"
  >
    <VisXYContainer
      :data="indexed"
      :y-domain="yDomain"
      :svg-defs="svgDefs"
      :margin="{ top: 8, right: 8, bottom: 0, left: 0 }"
    >
      <VisStackedBar
        v-if="kind === 'bar'"
        :x="x"
        :y="[y]"
        :color="COLOR"
        :rounded-corners="3"
        :bar-padding="0.25"
      />
      <template v-else>
        <VisArea
          v-for="(segment, k) in areaSegments"
          :key="`${k}-${segment[0]!.i}`"
          :data="segment"
          :x="x"
          :y="y"
          color="url(#trend-fill)"
        />
        <VisLine :x="x" :y="y" :color="COLOR" :line-width="2" />
      </template>
      <VisAxis
        type="x"
        :tick-values="tickValues"
        :tick-format="tickFormat"
        :tick-line="false"
        :domain-line="false"
        :grid-line="false"
      />
      <VisAxis
        type="y"
        :tick-values="yTicks"
        :num-ticks="4"
        :tick-format="(v: number) => format(v)"
        :tick-line="false"
        :domain-line="false"
      />
      <VisTooltip />
      <VisCrosshair :template="tooltip" color="#0000" />
    </VisXYContainer>
  </ChartContainer>
</template>
