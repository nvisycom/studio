import { invoke } from "@tauri-apps/api/core";
import type { Policy, WorkspacePolicy } from "@nvisy/sdk/datatypes";
import type {
	RedactionInput,
	RedactionOutput,
	RedactionProvider,
} from "#console/providers/redaction";
import type { Repository } from "#console/repositories/types";
import { locateDocument } from "~/repositories/folder";
import { getRun, saveRun } from "~/repositories/runs";

/*
 * The local, engine-backed redaction provider: applies the reviewer's edits to a
 * local run's audit in-process. The engine reads the input from disk and writes
 * the redacted output as a sibling in the workspace folder (so it becomes a
 * persisted `redacted` document), returning its path; this provider reads that
 * output back for the studio's download, then or after a restart. Desktop-only;
 * injected by the plugin.
 */

/** The output the engine's `redact` command writes and returns. */
interface Redacted {
	name: string;
	path: string;
}

/** Resolve the policy definitions the redaction's run was detected with. The run
 *  records the policy ids it ran against, so redaction uses the same set. */
async function policiesForRun(
	repository: Repository,
	workspaceId: () => string,
	detectionId: string,
): Promise<Policy[]> {
	const run = await getRun(detectionId);
	if (!run) throw new Error(`local run ${detectionId} not found`);
	const ws = workspaceId();
	const policies = await Promise.all(
		run.policyIds.map((id) => repository.policies.getPolicy(ws, id)),
	);
	return policies.map((p: WorkspacePolicy) => p.definition);
}

/** A redacted output on disk, read back as a downloadable local output. */
async function readOutput(
	workspaceId: string,
	path: string,
	redactedAt: string,
): Promise<RedactionOutput> {
	// A raw response; number[] on the WebKitGTK fallback, which `Uint8Array`
	// accepts too.
	const raw = await invoke<ArrayBuffer | number[]>("documents_read", {
		workspaceId,
		path,
	});
	return {
		kind: "local",
		bytes: new Uint8Array(raw),
		fileName: path.split("/").pop() ?? path,
		redactedAt,
	};
}

/** Build the local, engine-backed redaction provider. */
export function createLocalRedactionProvider(
	repository: Repository,
	workspaceId: () => string,
): RedactionProvider {
	return {
		async produce(input: RedactionInput): Promise<RedactionOutput> {
			const ws = workspaceId();
			const run = await getRun(input.detectionId);
			if (!run) throw new Error(`local run ${input.detectionId} not found`);
			const policies = await policiesForRun(
				repository,
				workspaceId,
				input.detectionId,
			);
			// The input document is on disk; the engine reads it by (workspaceId,
			// path), redacts, and writes the sibling output itself — no bytes cross
			// IPC. The run records which document it was.
			const document = await locateDocument(ws, run.fileId);
			const redacted = await invoke<Redacted>("redact", {
				document,
				policies,
				audit: input.audit,
				edits: input.edits,
			});

			// The run remembers its output, so a restart can offer it again.
			const output = {
				path: redacted.path,
				redactedAt: new Date().toISOString(),
			};
			await saveRun({ ...run, output });
			return readOutput(ws, output.path, output.redactedAt);
		},

		// The output this run's redaction wrote, so the studio offers its
		// download again after a restart.
		async findLatest(detectionId: string): Promise<RedactionOutput | null> {
			const run = await getRun(detectionId);
			if (!run?.output) return null;
			return readOutput(workspaceId(), run.output.path, run.output.redactedAt);
		},
	};
}
