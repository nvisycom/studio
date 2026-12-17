import { invoke } from "@tauri-apps/api/core";
import type {
	RedactionInput,
	RedactionOutput,
	RedactionProvider,
} from "#console/providers/redaction";
import type { Repository } from "#console/repositories/types";
import { locateDocument, readFile } from "~/repositories/folder";
import {
	type LocalRedaction,
	listRedactionRecords,
	saveRedaction,
} from "~/repositories/redaction-records";
import { policyDefinitions } from "~/repositories/policies";
import { getRun } from "~/repositories/runs";
import { sha256Hex } from "~/utils/hash";
import { keyedQueue } from "~/utils/queue";

/*
 * The local, engine-backed redaction provider: applies the reviewer's edits to a
 * local run's pending report in-process. The engine reads the input from disk, writes the
 * redacted output as a sibling in the workspace folder (so it becomes a
 * persisted `redacted` document), and returns its path and digest, which are
 * recorded as the run's redaction. The provider reads the output back for the
 * studio's download, then or after a restart, as long as the file is still the
 * one that redaction wrote. Desktop-only; injected by the plugin.
 */

/** The output the engine's `redact` command writes and returns. */
interface Redacted {
	path: string;
	sha256: string;
}

/** A redaction's output as a downloadable local output. */
function toRedactionOutput(
	redaction: LocalRedaction,
	bytes: Uint8Array<ArrayBuffer>,
): RedactionOutput {
	return {
		kind: "local",
		bytes,
		fileName: redaction.path.split("/").pop() ?? redaction.path,
		redactedAt: redaction.createdAt,
	};
}

/**
 * Each workspace's redactions, run one at a time: every redaction of a document
 * writes the same output file, so the engine's write and the record of it go
 * together before the next redaction starts, and the newest record is always
 * the one for the file on disk.
 */
const inRedactionQueue = keyedQueue();

/** Build the local, engine-backed redaction provider. */
export function createLocalRedactionProvider(
	repository: Repository,
	workspaceId: () => string,
): RedactionProvider {
	/** Redact a run's document and record the output the engine wrote. */
	async function redact(
		ws: string,
		input: RedactionInput,
	): Promise<RedactionOutput> {
		const run = await getRun(input.detectionId);
		if (!run) throw new Error(`local run ${input.detectionId} not found`);
		// Redact with the policies the run was detected with.
		const policies = await policyDefinitions(repository, ws, run.policyIds);
		// The input document is on disk; the engine reads it by (workspaceId,
		// path), redacts, and writes the sibling output itself.
		const document = await locateDocument(ws, run.fileId);
		const redacted = await invoke<Redacted>("redact", {
			request: {
				document,
				policies,
				pending: run.pending,
				edits: input.edits,
			},
		});

		const redaction: LocalRedaction = {
			id: crypto.randomUUID(),
			workspaceId: ws,
			detectionId: run.id,
			documentId: run.fileId,
			path: redacted.path,
			sha256: redacted.sha256,
			createdAt: new Date().toISOString(),
		};
		await saveRedaction(redaction);
		return toRedactionOutput(redaction, await readFile(ws, redacted.path));
	}

	return {
		produce: (input: RedactionInput): Promise<RedactionOutput> => {
			const ws = workspaceId();
			return inRedactionQueue(ws, () => redact(ws, input));
		},

		// The output the run's newest redaction wrote, so the studio offers its
		// download again after a restart; none once the file has been replaced.
		// The bytes are read to be returned, so they are checked against the
		// recorded digest directly.
		async findLatest(detectionId: string): Promise<RedactionOutput | null> {
			const ws = workspaceId();
			const redaction = (await listRedactionRecords(ws)).find(
				(r) => r.detectionId === detectionId,
			);
			if (!redaction) return null;
			const bytes = await readFile(ws, redaction.path).catch(() => null);
			if (!bytes || (await sha256Hex(bytes)) !== redaction.sha256) return null;
			return toRedactionOutput(redaction, bytes);
		},
	};
}
