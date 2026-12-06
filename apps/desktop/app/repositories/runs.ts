import type { Audit } from "@nvisy/sdk/datatypes";
import { parseBody, storeGet, storeListAll, storeUpsert } from "./store";

/*
 * The on-device run record: the local counterpart to a server detection, in an
 * honest local shape rather than a `WorkspaceDetection`. A server detection is
 * a log of an async pipeline job (pipeline, status lifecycle, account); an
 * on-device detection is a synchronous engine call. A LocalRun records what
 * actually happened: which policies ran, on which document, how many entities
 * were found, when, and the audit, so the run can be reviewed and redacted later
 * without running again.
 *
 * Runs are stored in the `detections` table. They back the detections list, the
 * studio's restore of a document's latest audit, and redaction; the redactions
 * each run produced are records of their own (see `redaction-records`).
 */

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
	/** How many entities the detection found, for the list display. */
	entityCount: number;
	ranAt: string;
	/** The detection result, kept so the run can be restored and redacted. */
	audit: Audit;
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
