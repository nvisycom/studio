import type { PartEntity, ReportSummary } from "@nvisy/sdk/datatypes";
import { parseBody, storeGet, storeListAll, storeUpsert } from "./store";

/*
 * The on-device run record: the local counterpart to a server detection, in an
 * honest local shape rather than a `WorkspaceDetection`. A server detection is
 * a log of an async pipeline job (pipeline, status lifecycle, account); an
 * on-device detection is a synchronous engine call. A LocalRun records what
 * actually happened: which policies ran, on which document, when, the entities
 * found, and the engine's pending report, so the run can be reviewed and
 * redacted later without running again.
 *
 * Runs are stored in the `detections` table. They back the detections list, the
 * studio's restore of a document's latest report, and redaction; the redactions
 * each run produced are records of their own (see `redaction-records`).
 */

/**
 * The engine's pending report, as it serialized it: the full report (every
 * entity with its trail, dropped ones included) and what redaction replays. It
 * goes back to the engine whole; only its report's parts are read here, for an
 * entity's trail and the report download.
 */
export interface PendingReport {
	report: {
		parts: {
			id: string[];
			modality: PartEntity["modality"];
			entities: PartEntity["entity"][];
		}[];
	};
}

/** One on-device detection run. */
export interface LocalRun {
	id: string;
	workspaceId: string;
	/** The policies this ran against, so the run can be redacted with the same
	 *  set. */
	policyIds: string[];
	/** The document this ran over, and its name when it ran. */
	fileId: string;
	fileName: string;
	ranAt: string;
	/** The entities the detection kept, as the studio lists them. */
	summary: ReportSummary;
	/** The engine's pending report, kept so the run can be redacted. */
	pending: PendingReport;
}

/** Persist a run to the store. */
export async function saveRun(run: LocalRun): Promise<void> {
	await storeUpsert("detections", {
		id: run.id,
		workspaceId: run.workspaceId,
		name: run.fileName,
		kind: null,
		updatedAt: run.ranAt,
		body: JSON.stringify(run),
	});
}

/** One run by id, or null if absent. */
export async function getRun(id: string): Promise<LocalRun | null> {
	const record = await storeGet("detections", id);
	return record ? parseBody<LocalRun>(record) : null;
}

/** All runs in a workspace, newest first. */
export async function listRuns(workspaceId: string): Promise<LocalRun[]> {
	return (await storeListAll("detections", workspaceId)).map((record) =>
		parseBody<LocalRun>(record),
	);
}
