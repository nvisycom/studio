import type { LocalDocument } from "./documents";
import { parseBody, storeDelete, storeListAll, storeUpsert } from "./store";

/*
 * The on-device redaction record, one per redaction of a local detection, kept
 * in the store's `redactions` table. A redaction writes its output beside the
 * source document, and every redaction of that document writes the same file,
 * so saving one drops the records of those whose output it replaced. The record
 * keeps the output's digest, so it stands only while the file on disk is still
 * the one it wrote.
 */

/** One on-device redaction. */
export interface LocalRedaction {
	id: string;
	workspaceId: string;
	/** The local run (detection) it applied. */
	detectionId: string;
	/** The source document it redacted. */
	documentId: string;
	/** The output's path within the workspace folder. */
	path: string;
	/** Lower-case hex SHA-256 of the output as written. */
	sha256: string;
	createdAt: string;
}

/** Every redaction record in a workspace, newest first. */
export async function listRedactionRecords(
	workspaceId: string,
): Promise<LocalRedaction[]> {
	return (await storeListAll("redactions", workspaceId)).map((record) =>
		parseBody<LocalRedaction>(record),
	);
}

/** Save a redaction, dropping the records of earlier ones it overwrote. */
export async function saveRedaction(redaction: LocalRedaction): Promise<void> {
	for (const earlier of await listRedactionRecords(redaction.workspaceId)) {
		if (earlier.path === redaction.path) {
			await storeDelete("redactions", earlier.id);
		}
	}
	await storeUpsert("redactions", {
		id: redaction.id,
		workspaceId: redaction.workspaceId,
		name: redaction.path,
		kind: null,
		updatedAt: redaction.createdAt,
		body: JSON.stringify(redaction),
	});
}

/** A redaction whose output is still on disk, with that file's record. */
export interface CurrentRedaction {
	redaction: LocalRedaction;
	output: LocalDocument;
}

/**
 * The redactions whose output is still the file they wrote. `documents` should
 * come straight from a folder scan, so the digest is compared against the file
 * as it is.
 */
export async function currentRedactions(
	workspaceId: string,
	documents: LocalDocument[],
): Promise<CurrentRedaction[]> {
	const byPath = new Map(documents.map((d) => [d.path, d]));
	return (await listRedactionRecords(workspaceId)).flatMap((redaction) => {
		const output = byPath.get(redaction.path);
		return output?.hash === redaction.sha256 ? [{ redaction, output }] : [];
	});
}
