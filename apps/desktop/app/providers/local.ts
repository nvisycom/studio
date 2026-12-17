import { invoke } from "@tauri-apps/api/core";
import type {
	DocumentContext,
	HiddenContentPolicy,
	PartEntity,
	Policy,
	ReportSummary,
	WorkspaceDetectionSummary,
} from "@nvisy/sdk/datatypes";
import type {
	DetectionInput,
	DetectionProvider,
	DetectionResult,
	DetectionSource,
} from "#console/providers/types";
import type { Repository } from "#console/repositories/types";
import { locateDocument, workspaceHandle } from "~/repositories/folder";
import { policyDefinitions } from "~/repositories/policies";
import { reconcileFolder } from "~/repositories/documents";
import { createWorkspacesRepository } from "~/repositories/workspaces";
import { currentRedactions } from "~/repositories/redaction-records";
import {
	getRun,
	listRuns,
	type LocalRun,
	type PendingReport,
	saveRun,
} from "~/repositories/runs";
import { LOCAL_AUTHOR } from "~/repositories/store";

/*
 * The local, engine-backed detection provider for a local workspace. `produce`
 * resolves the source's policies and runs the on-device engine over the
 * document in the workspace folder: synchronous, in-process, returning the
 * report directly (no job, no status stream). Each run is stored, so `list` and
 * `listForFile` list them, `loadReport` loads one's entities, `loadEntity` one
 * entity's trail, and `downloadReport` its full report.
 *
 * This is desktop-only (it imports Tauri). It is injected into the detection seam
 * by the desktop plugin; the shared layer never imports it.
 */

/** What the engine needs to run a detection: the governance policies, the
 *  effective per-run scope, and what becomes of hidden content. */
interface ResolvedSource {
	/** The policy ids the run executes against (persisted so it can be redacted
	 *  again offline). */
	policyIds: string[];
	policies: Policy[];
	scope?: DocumentContext;
	hiddenContent?: HiddenContentPolicy;
}

/**
 * Resolve a detection source to what the engine runs. A policy run takes the
 * given ids; a labels run is server-only and rejected here. Returns the
 * governance `Policy` definitions (not the workspace wrappers), which is what
 * the engine takes, plus the effective scope, and the hidden-content policy:
 * the run's own, else the workspace's, as a server run falls back.
 */
async function resolveSource(
	repository: Repository,
	workspaceId: () => string,
	source: DetectionSource,
): Promise<ResolvedSource> {
	const ws = workspaceId();
	// The server expands a label set into a policy at detect time; the engine has
	// no such expansion, so a labels run needs a server workspace.
	if (source.kind === "labels") {
		throw new Error(
			"Detecting by labels isn't supported in a local workspace; choose policies instead.",
		);
	}
	const { policyIds } = source;
	const [policies, hiddenContent] = await Promise.all([
		policyDefinitions(repository, ws, policyIds),
		source.hiddenContent ??
			createWorkspacesRepository()
				.getWorkspace(ws)
				.then((workspace) => workspace.settings.hiddenContent),
	]);
	return {
		policyIds,
		policies,
		scope: source.scope,
		...(hiddenContent ? { hiddenContent } : {}),
	};
}

/** What the engine's `detect` command returns: the pending report redaction
 *  replays, and the entities it kept. */
interface Detected {
	pending: PendingReport;
	summary: ReportSummary;
}

/** A stored run, or the one error for a detection id with none. */
async function requireRun(detectionId: string): Promise<LocalRun> {
	const run = await getRun(detectionId);
	if (!run) throw new Error("No local run for that detection.");
	return run;
}

/** The workspace facts every detection row carries. */
interface RowContext {
	workspaceHandle: string;
	/** How many redactions each run has whose output is still on disk as
	 * written, by run id. */
	redactionCounts: Map<string, number>;
}

/**
 * The handle and redaction counts for a workspace's detection rows. A folder
 * that can't be read (moved, on a disconnected drive) leaves the counts empty
 * rather than hiding the stored history.
 */
async function rowContext(ws: string): Promise<RowContext> {
	const redactionCounts = new Map<string, number>();
	const documents = await reconcileFolder(ws).catch((error) => {
		console.warn("[detections] couldn't read the workspace folder", error);
		return [];
	});
	for (const { redaction } of await currentRedactions(ws, documents)) {
		redactionCounts.set(
			redaction.detectionId,
			(redactionCounts.get(redaction.detectionId) ?? 0) + 1,
		);
	}
	return { workspaceHandle: await workspaceHandle(ws), redactionCounts };
}

/**
 * Adapt an on-device run to the `WorkspaceDetectionSummary` shape the
 * detections page renders, so the history list works offline with no change to
 * the page.
 *
 * A run is synchronous and always complete, so the fields a local run has no
 * honest source for are synthesized: `status` is always `complete` (the engine
 * returns the report or throws, so there is no pending or failed row to list),
 * and the only account is the local user. A run keeps no intermediate. Its
 * redaction count is its redactions whose output is still on disk as written,
 * as the redactions list counts them. The rest map directly (`fileId` →
 * `inputDocumentId`, `fileName` → `inputDocumentName`, `ranAt` → `startedAt`
 * and `completedAt`).
 */
function runToDetection(
	run: LocalRun,
	context: RowContext,
): WorkspaceDetectionSummary {
	return {
		id: run.id,
		inputDocumentId: run.fileId,
		inputDocumentName: run.fileName,
		status: "complete",
		triggeredBy: LOCAL_AUTHOR,
		startedAt: run.ranAt,
		completedAt: run.ranAt,
		workspaceId: run.workspaceId,
		workspaceHandle: context.workspaceHandle,
		hasIntermediate: false,
		redactedOutputCount: context.redactionCounts.get(run.id) ?? 0,
		tags: [],
		policies: [],
	};
}

/** Build the local, engine-backed detection provider. */
export function createLocalDetectionProvider(
	repository: Repository,
	workspaceId: () => string,
): DetectionProvider {
	return {
		async produce(input: DetectionInput): Promise<DetectionResult> {
			const ws = workspaceId();
			const [{ policyIds, policies, scope, hiddenContent }, document] =
				await Promise.all([
					resolveSource(repository, workspaceId, input.source),
					locateDocument(ws, input.fileId),
				]);
			// The document already lives in the workspace folder, so the engine
			// reads it from disk by (workspaceId, path) — no bytes cross IPC, and the
			// id authorizes the folder. Runs synchronously, returns the report directly.
			// `scope` is the effective per-run scope and `hiddenContent` what
			// becomes of hidden content — the same a server run receives.
			const detected = await invoke<Detected>("detect", {
				request: {
					document,
					policies,
					...(scope ? { context: scope } : {}),
					...(hiddenContent ? { hiddenContent } : {}),
				},
			});

			// Persist the run so the detections list and restore-latest work offline.
			// The run id IS the detection id for the local path.
			const runId = crypto.randomUUID();
			await saveRun({
				id: runId,
				workspaceId: ws,
				policyIds,
				fileId: input.fileId,
				fileName: input.name,
				ranAt: new Date().toISOString(),
				summary: detected.summary,
				pending: detected.pending,
			});

			return { detectionId: runId, report: detected.summary };
		},

		async listForFile(fileId: string): Promise<WorkspaceDetectionSummary[]> {
			const ws = workspaceId();
			const context = await rowContext(ws);
			return (await listRuns(ws))
				.filter((run) => run.fileId === fileId)
				.map((run) => runToDetection(run, context));
		},

		async loadReport(detectionId: string): Promise<ReportSummary> {
			return (await requireRun(detectionId)).summary;
		},

		async loadEntity(
			detectionId: string,
			entityId: string,
		): Promise<PartEntity> {
			const run = await requireRun(detectionId);
			for (const part of run.pending.report.parts) {
				const entity = part.entities.find((e) => e.id === entityId);
				if (entity)
					return { modality: part.modality, id: part.id, entity } as PartEntity;
			}
			throw new Error("No entity with that id in the local run.");
		},

		// The engine renders no CSV here, so the report downloads as JSON.
		async downloadReport(detectionId: string): Promise<Blob> {
			const run = await requireRun(detectionId);
			const json = JSON.stringify(run.pending.report, null, 2);
			return new Blob([json], { type: "application/json" });
		},

		async list(ws: string): Promise<WorkspaceDetectionSummary[]> {
			const context = await rowContext(ws);
			return (await listRuns(ws)).map((run) => runToDetection(run, context));
		},
	};
}
