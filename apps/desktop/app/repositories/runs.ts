import type { Audit } from "@nvisy/sdk/datatypes";
import type { LocalDocument } from "./documents";
import {
	parseBody,
	type StoreRecord,
	storeGet,
	storeList,
	storeUpsert,
} from "./store";

/*
 * The on-device run record — the local counterpart to a server detection, but an
 * honest local shape, NOT a `WorkspaceDetection`. A server detection is a log of
 * an async pipeline job (pipeline, status lifecycle, account, stored-document
 * reference); on-device detection is a synchronous engine call on a transient
 * document. A LocalRun records just what actually happened: which pipeline ran,
 * on what file, how many entities were found, when, and the audit (so the run can
 * be reviewed and redacted later without re-running).
 *
 * Runs are stored in the `detections` table and power the studio's restore-latest
 * (re-open a file's audit) and, later, an offline runs list.
 */

/** One on-device detection run. */
export interface LocalRun {
	id: string;
	workspaceId: string;
	/** The policies this ran against, so the run can be re-redacted offline
	 *  without re-resolving a source that no longer exists. */
	policyIds: string[];
	/** The document this ran over (documents are transient — we keep the name). */
	fileId: string;
	fileName: string;
	/** How many entities the detection found, for the list display. */
	entityCount: number;
	ranAt: string;
	/** The detection result, kept so the run can be restored and redacted. */
	audit: Audit;
	/** The output this run's latest redaction wrote, once it has one. */
	output?: RunOutput;
}

/**
 * A redaction's output on disk. The file is the document's one redacted
 * sibling, which a later redaction (from any run) or an edit in the folder
 * replaces, so its digest says whether it is still this run's.
 */
export interface RunOutput {
	path: string;
	redactedAt: string;
	sha256: string;
}

/** Parse a run's body (the audit is serialized within it). */
function parseRun(record: StoreRecord): LocalRun {
	return parseBody<LocalRun>(record);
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
	return record ? parseRun(record) : null;
}

/**
 * All runs in a workspace, newest-first — the detection-history list offline,
 * and where redaction outputs are found. The store lists `detections`
 * newest-first and workspace-scoped, a page at a time; every page is read.
 */
export async function listRuns(workspaceId: string): Promise<LocalRun[]> {
	const runs: LocalRun[] = [];
	let after: string | undefined;
	do {
		const page = await storeList("detections", { workspaceId, after });
		runs.push(...page.items.map(parseRun));
		after = page.nextCursor;
	} while (after);
	return runs;
}

/** A run whose redacted output is still on disk, with that file's record. */
export interface CurrentOutput {
	run: LocalRun;
	output: RunOutput;
	file: LocalDocument;
}

/**
 * The runs whose redacted output is still the file they wrote. Every run of a
 * document writes the same file beside it, so a run's output stands only while
 * that file's record has the digest the run saved; `records` should come
 * straight from a folder scan, so the comparison is against the file as it is.
 */
export async function currentOutputs(
	workspaceId: string,
	records: LocalDocument[],
): Promise<CurrentOutput[]> {
	const byPath = new Map(records.map((d) => [d.path, d]));
	return (await listRuns(workspaceId)).flatMap((run) => {
		const output = run.output;
		const file = output && byPath.get(output.path);
		return output && file?.hash === output.sha256
			? [{ run, output, file }]
			: [];
	});
}
