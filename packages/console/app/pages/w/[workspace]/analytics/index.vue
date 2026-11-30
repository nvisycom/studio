<script setup lang="ts">
import { AlertTriangle, BarChart3, ScanSearch, Upload } from "@lucide/vue";
import type { BreakdownRow } from "#console/components/pages/analytics/AnalyticsBreakdown.vue";
import AnalyticsBreakdown from "#console/components/pages/analytics/AnalyticsBreakdown.vue";
import MetricBlock from "#console/components/pages/analytics/MetricBlock.vue";
import TrendChart from "#console/components/pages/analytics/TrendChartLazy.vue";
import { EmptyState } from "#console/components/shared";
import { Button } from "#console/components/ui/button";
import { Skeleton } from "#console/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "#console/components/ui/tabs";
import { HeaderSocket, SectionTabs } from "#console/components/layout/header";
import {
	ANALYTICS_RANGES,
	type AnalyticsRange,
	type PeriodTotals,
	pointDelta,
	relativeDelta,
} from "#console/utils/analytics";

definePageMeta({
	pageCategory: "header.category.analytics",
	hideCategory: true,
});

const { t, locale } = useI18n();
const { wLink } = useWorkspaceLink();

// Server-only: hidden from the nav for a local workspace; redirect out if its
// route is reached directly (bookmark / command menu) while local.
useServerOnlyPage();
const sectionTabs = useSectionTabs();
useHead({ title: () => t("analytics.overview.title") });

// The range lives in the URL (`?range=30d`), so a view can be shared or reloaded.
const route = useRoute();
const router = useRouter();
const rangeFromQuery = () =>
	ANALYTICS_RANGES.find((r) => r === route.query.range) ?? "30d";
const range = ref<AnalyticsRange>(rangeFromQuery());
// Back/forward (or a link) can change the query while the page stays mounted.
watch(
	() => route.query.range,
	() => {
		range.value = rangeFromQuery();
	},
);
watch(range, (next) => {
	if (route.query.range !== next)
		router.replace({ query: { ...route.query, range: next } });
});

const { analytics, isLoading } = useAnalytics();
const trend = useDetectionTrend(range);

// ── Measures: what a metric block shows and the chart plots ────────────────
type Measure = "detections" | "errorRate" | "avgDuration";
const measure = ref<Measure>("detections");

const percent = (v: number) => `${(v * 100).toFixed(1)}%`;
const count = (v: number) => Math.round(v).toLocaleString();

const MEASURES: Record<
	Measure,
	{
		kind: "bar" | "line";
		of: (p: PeriodTotals) => number | undefined;
		format: (v: number) => string;
	}
> = {
	detections: { kind: "bar", of: (p) => p.detections, format: count },
	errorRate: { kind: "line", of: (p) => p.errorRate, format: percent },
	avgDuration: {
		kind: "line",
		of: (p) => p.avgDurationMs,
		format: formatDurationMs,
	},
};

const measureLabel = (m: Measure) => t(`analytics.metrics.${m}`);

const metrics = computed(() => {
	const cur = trend.current.value;
	const prev = trend.previous.value;
	const spark = (m: Measure) =>
		trend.buckets.value.map((b) => MEASURES[m].of(b) ?? null);
	const show = (m: Measure, v: number | undefined) =>
		v === undefined ? "—" : MEASURES[m].format(v);
	const p95 = analytics.value?.detections.p95DurationMs;
	return [
		{
			key: "detections" as const,
			value: show("detections", cur.detections),
			delta: relativeDelta(cur.detections, prev.detections, null),
			spark: spark("detections"),
			sub: undefined,
		},
		{
			key: "errorRate" as const,
			value: show("errorRate", cur.errorRate),
			delta: pointDelta(
				cur.errorRate,
				prev.errorRate,
				false,
				t("analytics.metrics.points"),
			),
			spark: spark("errorRate"),
			sub: undefined,
		},
		{
			key: "avgDuration" as const,
			value: show("avgDuration", cur.avgDurationMs),
			delta: relativeDelta(cur.avgDurationMs, prev.avgDurationMs, false),
			spark: spark("avgDuration"),
			sub:
				p95 === undefined
					? undefined
					: t("analytics.metrics.p95", { duration: formatDurationMs(p95) }),
		},
	];
});

// ── Chart ───────────────────────────────────────────────────────────────────
const chartPoints = computed(() =>
	trend.buckets.value.map((b) => ({
		start: b.start,
		value: MEASURES[measure.value].of(b) ?? null,
	})),
);
// A count chart of all zeros is empty; for a rate or duration any value is
// data, a 0% error rate included.
const chartHasData = computed(() =>
	MEASURES[measure.value].kind === "bar"
		? chartPoints.value.some((p) => (p.value ?? 0) > 0)
		: chartPoints.value.some((p) => p.value !== null),
);

const fmt = (opts: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat(locale.value, opts);
const tickLabel = (start: Date) =>
	trend.bucket.value === "month"
		? fmt({ month: "short" }).format(start)
		: fmt({ month: "short", day: "numeric" }).format(start);
const bucketLabel = (start: Date) => {
	switch (trend.bucket.value) {
		case "month":
			return fmt({ month: "long", year: "numeric" }).format(start);
		case "week":
			return t("analytics.chart.weekOf", {
				date: fmt({ month: "short", day: "numeric" }).format(start),
			});
		default:
			return fmt({ weekday: "short", month: "short", day: "numeric" }).format(
				start,
			);
	}
};

// ── Breakdowns (all time; the snapshot isn't range-scoped) ─────────────────
function toRows<T>(
	items: T[],
	spec: {
		value: (i: T) => number;
		label: (i: T) => string;
		format: (i: T) => string;
		keyOf: (i: T) => string;
		sub?: (i: T) => string;
		to?: (i: T) => string;
	},
): BreakdownRow[] {
	const total = items.reduce((s, i) => s + spec.value(i), 0);
	return items
		.filter((i) => spec.value(i) > 0)
		.sort((a, b) => spec.value(b) - spec.value(a))
		.map((i) => ({
			key: spec.keyOf(i),
			label: spec.label(i),
			value: spec.format(i),
			sub: spec.sub?.(i),
			fraction: total > 0 ? spec.value(i) / total : 0,
			to: spec.to?.(i),
		}));
}

const detectionsByStatus = computed<BreakdownRow[]>(() =>
	toRows(analytics.value?.detections.byStatus ?? [], {
		value: (e) => e.count,
		label: (e) => t(`detections.detectionStatus.${e.status}`),
		format: (e) => e.count.toLocaleString(),
		keyOf: (e) => e.status,
		to: (e) => wLink(`/detections?status=${e.status}`),
	}),
);

const storageByKind = computed<BreakdownRow[]>(() =>
	toRows(analytics.value?.storage.byKind ?? [], {
		value: (e) => e.totalBytes,
		label: (e) => t(`documents.kind.${e.kind}`),
		format: (e) => formatFileSize(e.totalBytes),
		keyOf: (e) => e.kind,
		sub: (e) => t("analytics.metrics.files", { count: e.fileCount }),
	}),
);

// A workspace that has never run a detection or stored a file gets one empty
// state instead of a page of empty charts.
const isEmpty = computed(
	() =>
		!!analytics.value &&
		analytics.value.detections.total === 0 &&
		analytics.value.storage.fileCount === 0,
);
// Still fetching the first snapshot or the first range; a failed range request
// shows the error instead of loading forever.
const isLoadingFirst = computed(
	() =>
		(isLoading.value && !analytics.value) ||
		(!trend.hasData.value && !trend.error.value),
);
</script>

<template>
  <div class="flex flex-1 flex-col p-4 pt-4 pb-6">
    <div class="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <HeaderSocket>
        <SectionTabs :tabs="sectionTabs.observability.value" />
      </HeaderSocket>

      <!-- Range: drives the metrics and the chart; breakdowns are all time.
           Nothing to range over while the workspace is empty. -->
      <div
        v-if="!isEmpty"
        class="flex flex-wrap items-center justify-between gap-3"
      >
        <p class="text-sm text-muted-foreground">
          {{
            t("analytics.range.comparison", {
              range: t(`analytics.range.${range}`),
            })
          }}
        </p>
        <Tabs v-model="range">
          <TabsList>
            <TabsTrigger v-for="r in ANALYTICS_RANGES" :key="r" :value="r">
              {{ t(`analytics.range.short.${r}`) }}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <!-- Unframed, like the tables' empty states across the app. -->
      <EmptyState
        v-if="isEmpty"
        :icon="BarChart3"
        :title="t('analytics.empty.title')"
        :description="t('analytics.empty.description')"
      >
        <div class="flex flex-wrap justify-center gap-2">
          <Button as-child size="sm">
            <NuxtLink :to="wLink('/documents')">
              <Upload :size="14" />
              {{ t("analytics.empty.upload") }}
            </NuxtLink>
          </Button>
          <Button as-child size="sm" variant="outline">
            <NuxtLink :to="wLink('/studio')">
              <ScanSearch :size="14" />
              {{ t("analytics.empty.studio") }}
            </NuxtLink>
          </Button>
        </div>
      </EmptyState>

      <template v-else>
        <div
          v-if="trend.error.value && !trend.hasData.value"
          role="alert"
          class="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertTriangle :size="16" class="shrink-0" />
          {{ t("analytics.loadFailed") }}
        </div>

        <template v-else>
          <!-- Metric blocks: pick one to chart it. -->
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <template v-if="isLoadingFirst">
              <Skeleton v-for="i in 4" :key="i" class="h-[92px] rounded-xl" />
            </template>
            <template v-else>
              <MetricBlock
                v-for="m in metrics"
                :key="m.key"
                :label="measureLabel(m.key)"
                :value="m.value"
                :delta="m.delta"
                :spark="m.spark"
                :sub="m.sub"
                :active="measure === m.key"
                selectable
                @select="measure = m.key"
              />
              <MetricBlock
                :label="t('analytics.metrics.storage')"
                :value="formatFileSize(analytics?.storage.totalBytes ?? 0)"
                :sub="
                  t('analytics.metrics.files', {
                    count: analytics?.storage.fileCount ?? 0,
                  })
                "
                :to="wLink('/documents')"
              />
            </template>
          </div>

          <!-- The selected measure over the range. -->
          <section class="rounded-xl border border-border/60 bg-card">
            <header
              class="flex items-baseline justify-between gap-3 border-b border-border/60 px-4 py-3"
            >
              <h3 class="text-sm font-medium text-foreground">
                {{ measureLabel(measure) }}
              </h3>
              <span class="text-xs text-muted-foreground">
                {{ t(`analytics.chart.per.${trend.bucket.value}`) }}
              </span>
            </header>
            <div class="px-2 pt-3 pb-2">
              <Skeleton v-if="isLoadingFirst" class="h-[240px] w-full" />
              <div
                v-else-if="!chartHasData"
                class="flex h-[240px] items-center justify-center text-sm text-muted-foreground"
              >
                {{ t("analytics.chart.empty") }}
              </div>
              <TrendChart
                v-else
                :points="chartPoints"
                :kind="MEASURES[measure].kind"
                :label="measureLabel(measure)"
                :format="MEASURES[measure].format"
                :tick-label="tickLabel"
                :bucket-label="bucketLabel"
              />
            </div>
          </section>

        </template>

        <div class="grid gap-3 md:grid-cols-2">
          <AnalyticsBreakdown
            :title="t('analytics.breakdowns.detectionsByStatus')"
            :caption="t('analytics.breakdowns.allTime')"
            :rows="detectionsByStatus"
            :empty-text="t('analytics.breakdowns.noDetections')"
          />
          <AnalyticsBreakdown
            :title="t('analytics.breakdowns.storageByKind')"
            :caption="t('analytics.breakdowns.allTime')"
            :rows="storageByKind"
            :empty-text="t('analytics.breakdowns.noStorage')"
          />
        </div>
      </template>
    </div>
  </div>
</template>
