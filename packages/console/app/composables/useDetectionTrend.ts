import type { MaybeRefOrGetter } from "vue";
import {
	type AnalyticsRange,
	bucketize,
	periodTotals,
	pointsIn,
	RANGE_BUCKET,
	RANGE_DAYS,
	rangeWindows,
} from "#console/utils/analytics";

/**
 * Detection activity over a date range, compared with the period before it.
 *
 * The two periods are fetched as separate requests: the server caps a window at
 * 366 days, so a single window spanning both would be rejected for the 12-month
 * range. The points are split into the current and previous totals, plus the
 * current period's day/week/month buckets for the chart and the sparklines.
 */
export function useDetectionTrend(range: MaybeRefOrGetter<AnalyticsRange>) {
	const { currentWorkspaceId } = useWorkspaceContext();

	// "Today" advances at UTC midnight (the server's day boundary), so a page left
	// open moves its window, and the query key with it, to the new day.
	const now = ref(new Date());
	let timer: ReturnType<typeof setTimeout> | undefined;
	const scheduleRollover = () => {
		const t = new Date();
		const next = Date.UTC(
			t.getUTCFullYear(),
			t.getUTCMonth(),
			t.getUTCDate() + 1,
		);
		timer = setTimeout(
			() => {
				now.value = new Date();
				scheduleRollover();
			},
			next - t.getTime() + 1000,
		);
	};
	scheduleRollover();
	onScopeDispose(() => clearTimeout(timer));

	const windows = computed(() =>
		rangeWindows(RANGE_DAYS[toValue(range)], now.value),
	);

	const query = workspaceQuery(
		"analytics-trend",
		async ({ client, workspaceId }) => {
			const { current, previous } = windows.value;
			const [cur, prev] = await Promise.all([
				client.analytics.getDetectionTimeSeries(workspaceId, current),
				client.analytics.getDetectionTimeSeries(workspaceId, previous),
			]);
			return { points: [...prev.points, ...cur.points] };
		},
		{
			key: () => [
				"analytics-trend",
				currentWorkspaceId.value,
				windows.value.current.from,
				windows.value.current.to,
			],
		},
	);

	const points = computed(() => query.data.value?.points ?? []);
	const currentPoints = computed(() =>
		pointsIn(points.value, windows.value.current),
	);

	return {
		current: computed(() => periodTotals(currentPoints.value)),
		previous: computed(() =>
			periodTotals(pointsIn(points.value, windows.value.previous)),
		),
		buckets: computed(() =>
			bucketize(
				currentPoints.value,
				windows.value.current,
				RANGE_BUCKET[toValue(range)],
			),
		),
		bucket: computed(() => RANGE_BUCKET[toValue(range)]),
		isLoading: query.isLoading,
		error: query.error,
		hasData: computed(() => !!query.data.value),
	};
}
