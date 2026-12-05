import { invoke } from "@tauri-apps/api/core";
import type { Policy, WorkspacePolicy } from "@nvisy/sdk/datatypes";
import type {
	RedactionInput,
	RedactionOutput,
	RedactionProvider,
} from "#console/providers/redaction";
import type { Repository } from "#console/repositories/types";
import { locateDocument } from "~/repositories/folder";
import { getRun, type RunOutput, saveRun } from "~/repositories/runs";
import { sha256Hex } from "~/utils/hash";

/*
 * The local, engine-backed redaction provider: applies the reviewer's edits to a
 * local run's audit in-process. The engine reads the input from disk and writes
 * the redacted output as a sibling in the workspace folder (so it becomes a
 * persisted `redacted` document), returning its path; this provider reads that
 * output back for the studio's download, then or after a restart, as long as
 * the file is still the one this run wrote. Desktop-only; injected by the plugin.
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

/** A file in the workspace folder, read whole. */
async function readFile(
	workspaceId: string,
	path: string,
): Promise<Uint8Array<ArrayBuffer>> {
	// A raw response; number[] on the WebKitGTK fallback, which `Uint8Array`
	// accepts too.
	const raw = await invoke<ArrayBuffer | number[]>("documents_read", {
		workspaceId,
		path,
	});
	return new Uint8Array(raw);
}

/** A run's output as a downloadable local output. */
function toRedactionOutput(
	output: RunOutput,
	bytes: Uint8Array<ArrayBuffer>,
): RedactionOutput {
	return {
		kind: "local",
		bytes,
		fileName: output.path.split("/").pop() ?? output.path,
		redactedAt: output.redactedAt,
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
			const bytes = await readFile(ws, redacted.path);
			const output: RunOutput = {
				path: redacted.path,
				redactedAt: new Date().toISOString(),
				sha256: await sha256Hex(bytes),
			};
			await saveRun({ ...run, output });
			return toRedactionOutput(output, bytes);
		},

		// The output this run's redaction wrote, so the studio offers its
		// download again after a restart; none once the file has been replaced.
		async findLatest(detectionId: string): Promise<RedactionOutput | null> {
			const run = await getRun(detectionId);
			if (!run?.output) return null;
			const bytes = await readFile(workspaceId(), run.output.path).catch(
				() => null,
			);
			if (!bytes || (await sha256Hex(bytes)) !== run.output.sha256) return null;
			return toRedactionOutput(run.output, bytes);
		},
	};
}
