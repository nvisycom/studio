import type {
	Artifacts,
	DocumentContext,
	HiddenContentPolicy,
	PartEntity,
	ReportSummary,
	WorkspaceDetectionSummary,
} from "@nvisy/sdk/datatypes";

/*
 * The detection seam: a narrow interface for the two backend operations the
 * studio delegates — running a detection and restoring a file's latest one. It
 * is deliberately NOT a full unified interface over the whole detection
 * lifecycle: SSE status streaming and server-side storage have no honest local
 * equivalent, so those stay in `useStudioDetection` (server paths hidden
 * offline). Only the "produce / restore a report" boundary, where the two
 * backends genuinely agree (on the shared `ReportSummary` and `PartEntity`
 * types), is seamed.
 *
 * ServerDetectionProvider runs the detection against the server (createDetection
 * → stream → listEntities); LocalDetectionProvider invokes the on-device engine.
 * The studio composable calls the injected provider and never knows which is in
 * play.
 */

/**
 * How a detection run decides *what to detect*. Two shapes that both resolve to
 * the same thing (a set of policies to run), differing only in where that set
 * comes from:
 *
 * - `policy` — a run against existing workspace policies, named directly by id.
 * - `labels` — a run over a set of built-in labels, which the server expands
 *   into a policy at detect time. The no-setup path: detect these entity
 *   types without authoring or saving anything.
 *
 * Both carry an optional per-run {@link DocumentContext} scope (jurisdictions,
 * languages, document labels) applied to the run, and what becomes of the
 * document's hidden content ({@link HiddenContentPolicy}; unset strips it all).
 */
export type DetectionSource = (
	| { kind: "policy"; policyIds: string[] }
	| { kind: "labels"; labels: string[] }
) & { scope?: DocumentContext; hiddenContent?: HiddenContentPolicy };

/** Everything a detection run needs, from data the studio page already holds. */
export interface DetectionInput {
	/** The document id (server reference / local file identity). */
	fileId: string;
	/** The document's display name. */
	name: string;
	/** What to detect: a policy set, or a labels run. */
	source: DetectionSource;
}

/** The result of a detection: its id (a local run's id is its stored run id)
 *  and the entities it found. */
export interface DetectionResult {
	detectionId: string;
	report: ReportSummary;
}

/** The detection backend the studio runs against. */
export interface DetectionProvider {
	/** Run a detection over the document, returning the entities it found. */
	produce(
		input: DetectionInput,
		onStatus?: (status: string) => void,
	): Promise<DetectionResult>;

	/**
	 * Every detection for a file, newest-first — the studio shows them as a list
	 * the reviewer picks from (and opens the newest on file open). Server: the
	 * workspace's detections filtered to the document; local: the file's stored
	 * runs.
	 */
	listForFile(fileId: string): Promise<WorkspaceDetectionSummary[]>;

	/**
	 * A detection's entities without their trails, dropped ones left out: what
	 * the studio lists and highlights.
	 */
	loadReport(detectionId: string): Promise<ReportSummary>;

	/**
	 * One entity of a detection with its full trail, dropped or not: what the
	 * trail view shows.
	 */
	loadEntity(detectionId: string, entityId: string): Promise<PartEntity>;

	/**
	 * A detection's full report as a file, in `format` when the backend can
	 * render it, else as JSON (the blob's type says which).
	 */
	downloadReport(detectionId: string, format: "json" | "csv"): Promise<Blob>;

	/**
	 * A detection's enrichment intermediates (an image's OCR layout, an audio
	 * clip's transcript), or `null` when it has none. Unset on a backend that
	 * keeps none.
	 */
	loadIntermediates?(detectionId: string): Promise<Artifacts | null>;

	/**
	 * The workspace's detection history, newest-first — backs the detections page.
	 *
	 * Optional: the server provider leaves this unset, because the detections page
	 * fetches the server's own paginated list directly (status/trigger filters,
	 * cursor paging — no local equivalent). The local provider implements it over
	 * the on-device runs, adapted to the `WorkspaceDetectionSummary` shape the page
	 * renders. When a provider sets it, the page reads history through the seam;
	 * otherwise it falls back to the SDK list.
	 */
	list?(workspaceId: string): Promise<WorkspaceDetectionSummary[]>;
}
