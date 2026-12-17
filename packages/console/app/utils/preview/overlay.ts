/** A finding's span over text: where it starts and ends, and the finding. */
export interface OverlaySpan<E> {
	start: number;
	end: number;
	e: E;
}

/** A run of text between edges, and the findings over it. */
export interface OverlayRun<E> {
	start: number;
	end: number;
	/**
	 * The innermost finding over the run: the shortest one covering it, so a
	 * finding nested in another stays reachable. Null over plain text.
	 */
	entity: E | null;
	/** Every finding over the run, `entity` included. */
	entityIds: string[];
	/**
	 * Whether every finding over the run is kept. One that's redacted still
	 * covers it, so a run reads as kept only when none is.
	 */
	suppressed: boolean;
}

/**
 * Text from 0 to `length` cut at every edge of the findings' spans (and of
 * `bounds`, such as syntax tokens'), so each run lies wholly inside or outside
 * every span: overlapping and nested findings each keep their own text. One
 * sweep over the spans in order, keeping those still open.
 */
export function overlayRuns<E extends { id: string; suppressed?: boolean }>(
	length: number,
	spans: readonly OverlaySpan<E>[],
	bounds: Iterable<number> = [],
): OverlayRun<E>[] {
	const edges = new Set<number>([0, length, ...bounds]);
	for (const span of spans) {
		edges.add(span.start);
		edges.add(span.end);
	}
	const points = [...edges]
		.filter((p) => p >= 0 && p <= length)
		.sort((a, b) => a - b);
	const sorted = [...spans].sort((a, b) => a.start - b.start);
	const runs: OverlayRun<E>[] = [];
	let open: OverlaySpan<E>[] = [];
	let next = 0;
	for (let p = 0; p < points.length - 1; p++) {
		const start = points[p]!;
		const end = points[p + 1]!;
		while (next < sorted.length && sorted[next]!.start <= start)
			open.push(sorted[next++]!);
		// Every span ends on an edge, so one still open past `start` covers the run.
		open = open.filter((span) => span.end > start);
		let innermost: OverlaySpan<E> | null = null;
		for (const span of open)
			if (!innermost || span.end - span.start < innermost.end - innermost.start)
				innermost = span;
		runs.push({
			start,
			end,
			entity: innermost?.e ?? null,
			entityIds: open.map((span) => span.e.id),
			suppressed: open.length > 0 && open.every((span) => !!span.e.suppressed),
		});
	}
	return runs;
}

/**
 * Mark the highlighted runs that meet a highlighted neighbour (one finding's
 * run giving way to another's, or a token edge inside one), so they draw as one
 * mark rather than a row of pills.
 */
export function joinRuns<R extends { entity: unknown }>(
	runs: readonly R[],
): (R & { joinStart?: boolean; joinEnd?: boolean })[] {
	return runs.map((run, i) =>
		run.entity
			? {
					...run,
					...(runs[i - 1]?.entity ? { joinStart: true } : {}),
					...(runs[i + 1]?.entity ? { joinEnd: true } : {}),
				}
			: run,
	);
}
