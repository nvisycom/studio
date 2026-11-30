import type { WorkspaceDetectionDayEntry } from "@nvisy/sdk/datatypes";

/*
 * Date-range math for the analytics surfaces. The server only returns daily
 * detection points over a `from`/`to` window, so everything range-shaped — the
 * period totals, the comparison against the previous period, and the chart's
 * day/week/month buckets — is derived here from those points.
 */

/** The ranges the analytics page offers, shortest first. */
export const ANALYTICS_RANGES = ["7d", "30d", "90d", "12m"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

/** Days covered by each range. */
export const RANGE_DAYS: Record<AnalyticsRange, number> = {
	"7d": 7,
	"30d": 30,
	"90d": 90,
	"12m": 365,
};

export type Bucket = "day" | "week" | "month";

/** Chart granularity per range: enough bars to read a trend, never hundreds. */
export const RANGE_BUCKET: Record<AnalyticsRange, Bucket> = {
	"7d": "day",
	"30d": "day",
	"90d": "week",
	"12m": "month",
};

/** A `YYYY-MM-DD` key from a Date's local parts (the server's date format). */
export function isoDate(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

/** A local Date from a `YYYY-MM-DD` key (no UTC shift). */
export function parseIsoDate(iso: string): Date {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

function addDays(d: Date, days: number): Date {
	const next = new Date(d);
	next.setDate(next.getDate() + days);
	return next;
}

export interface DateWindow {
	from: string;
	to: string;
}

/**
 * The current window (the last `days` days, today included) and the equally
 * long window right before it, for the period-over-period comparison.
 *
 * The server counts detections per UTC day, so "today" is the UTC date, held
 * as a local-midnight Date like every other calendar date here.
 */
export function rangeWindows(
	days: number,
	now: Date = new Date(),
): { current: DateWindow; previous: DateWindow } {
	const end = new Date(
		now.getUTCFullYear(),
		now.getUTCMonth(),
		now.getUTCDate(),
	);
	const start = addDays(end, -(days - 1));
	return {
		current: { from: isoDate(start), to: isoDate(end) },
		previous: {
			from: isoDate(addDays(start, -days)),
			to: isoDate(addDays(start, -1)),
		},
	};
}

/** Points whose date falls inside a window (inclusive). */
export function pointsIn(
	points: WorkspaceDetectionDayEntry[],
	window: DateWindow,
): WorkspaceDetectionDayEntry[] {
	return points.filter((p) => p.date >= window.from && p.date <= window.to);
}

/** Detection health over a set of days. */
export interface PeriodTotals {
	detections: number;
	/** Undefined when no detection in the period reached a terminal state. */
	errorRate?: number;
	/** Undefined when no detection in the period completed. */
	avgDurationMs?: number;
}

/**
 * A daily metric averaged over several days, weighted by each day's detection
 * count, so a busy day counts for more than a quiet one. Days that report no
 * value carry no weight; undefined when none do.
 */
function weighted(
	points: WorkspaceDetectionDayEntry[],
	value: (p: WorkspaceDetectionDayEntry) => number | undefined,
): number | undefined {
	let sum = 0;
	let weight = 0;
	for (const p of points) {
		const v = value(p);
		if (v === undefined || p.detections <= 0) continue;
		sum += v * p.detections;
		weight += p.detections;
	}
	return weight > 0 ? sum / weight : undefined;
}

export function periodTotals(
	points: WorkspaceDetectionDayEntry[],
): PeriodTotals {
	return {
		detections: points.reduce((sum, p) => sum + p.detections, 0),
		errorRate: weighted(points, (p) => p.errorRate),
		avgDurationMs: weighted(points, (p) => p.avgDurationMs),
	};
}

/** One chart bucket: its first day plus the totals of the days inside it. */
export interface TrendBucket extends PeriodTotals {
	start: Date;
}

/** The first day of the bucket that contains `d` (weeks start on Monday). */
function bucketStart(d: Date, bucket: Bucket): Date {
	const start = new Date(d);
	start.setHours(0, 0, 0, 0);
	if (bucket === "week")
		start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
	if (bucket === "month") start.setDate(1);
	return start;
}

function nextBucket(d: Date, bucket: Bucket): Date {
	const next = new Date(d);
	if (bucket === "day") next.setDate(next.getDate() + 1);
	else if (bucket === "week") next.setDate(next.getDate() + 7);
	else next.setMonth(next.getMonth() + 1);
	return next;
}

/**
 * Group a window's daily points into buckets, including empty ones, so the
 * chart has a bar or point for every day/week/month of the range.
 */
export function bucketize(
	points: WorkspaceDetectionDayEntry[],
	window: DateWindow,
	bucket: Bucket,
): TrendBucket[] {
	const byStart = new Map<string, WorkspaceDetectionDayEntry[]>();
	for (const p of points) {
		const key = isoDate(bucketStart(parseIsoDate(p.date), bucket));
		const list = byStart.get(key) ?? [];
		list.push(p);
		byStart.set(key, list);
	}
	// Compare calendar keys, not Date instants: where a DST shift skips local
	// midnight the cursor can carry a time of day past the last day's midnight.
	const out: TrendBucket[] = [];
	for (
		let cursor = bucketStart(parseIsoDate(window.from), bucket);
		isoDate(cursor) <= window.to;
		cursor = nextBucket(cursor, bucket)
	) {
		out.push({
			start: new Date(cursor),
			...periodTotals(byStart.get(isoDate(cursor)) ?? []),
		});
	}
	return out;
}

/** How a change in a metric reads: good, bad, or just different. */
export type DeltaTone = "good" | "bad" | "neutral";

export interface Delta {
	/** Signed change, e.g. "+12%" or "−0.4 pts". */
	text: string;
	tone: DeltaTone;
}

/**
 * Relative change between two periods, e.g. "+12%". Undefined when there's
 * nothing to compare against. `higherIsBetter` picks the tone: null means the
 * metric has no good direction (volume).
 */
export function relativeDelta(
	current: number | undefined,
	previous: number | undefined,
	higherIsBetter: boolean | null,
): Delta | undefined {
	if (current === undefined || previous === undefined || previous <= 0)
		return undefined;
	const change = (current - previous) / previous;
	return {
		text: `${change >= 0 ? "+" : "−"}${Math.abs(change * 100).toFixed(0)}%`,
		tone: toneFor(change, higherIsBetter),
	};
}

/**
 * Change of a rate between two periods in percentage points, e.g. "−0.4 pts":
 * a relative change of a rate ("error rate +50%") overstates small moves.
 */
export function pointDelta(
	current: number | undefined,
	previous: number | undefined,
	higherIsBetter: boolean | null,
	unit: string,
): Delta | undefined {
	if (current === undefined || previous === undefined) return undefined;
	const change = (current - previous) * 100;
	return {
		text: `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(1)} ${unit}`,
		tone: toneFor(change, higherIsBetter),
	};
}

function toneFor(change: number, higherIsBetter: boolean | null): DeltaTone {
	if (higherIsBetter === null || Math.abs(change) < 1e-9) return "neutral";
	return change > 0 === higherIsBetter ? "good" : "bad";
}
