import { type Nvisy, NvisyApiError } from "@nvisy/sdk";
import type {
	Artifacts,
	Audit,
	WorkspaceDetection,
	WorkspaceDetectionSummary,
} from "@nvisy/sdk/datatypes";
import type {
	DetectionInput,
	DetectionProvider,
	DetectionResult,
} from "./types";

/*
 * The server-backed detection provider. `produce` runs a detection against a set
 * of policies (named directly, or expanded from labels), streaming its status
 * until it settles, then fetches the analysis. `listForFile` returns the file's
 * detections (the switcher list), `loadAnalysis` a chosen one's audit and
 * `loadIntermediates` its enrichment intermediates. It needs the active
 * workspace id, captured per call.
 */

/** States that settle a detection — its analysis is ready at "complete". */
const TERMINAL: WorkspaceDetection["status"][] = ["complete", "failed"];

/** Build a server-backed detection provider over an SDK client + workspace. */
export function createServerDetectionProvider(
	client: Nvisy,
	workspaceId: () => string,
): DetectionProvider {
	/** Stream a detection's status until it settles, reporting each tick. */
	async function waitFor(
		detectionId: string,
		onStatus?: (status: string) => void,
	): Promise<WorkspaceDetection["status"]> {
		let last: WorkspaceDetection["status"] | null = null;
		for await (const event of client.detections.streamEvents(
			workspaceId(),
			detectionId,
		)) {
			last = event.status;
			onStatus?.(event.status);
			if (TERMINAL.includes(event.status)) break;
		}
		if (!last)
			throw new Error("The detection stream closed before any status.");
		return last;
	}

	return {
		async produce(
			input: DetectionInput,
			onStatus?: (status: string) => void,
		): Promise<DetectionResult> {
			const ws = workspaceId();
			// A run names its policies directly, or hands the server a label set
			// to expand into a policy at detect time.
			const { source } = input;
			const created = await client.detections.createDetection(ws, {
				documentId: input.fileId,
				...(source.kind === "policy"
					? { source: "policies", policyIds: source.policyIds }
					: { source: "labels", labels: source.labels }),
				...(source.scope ? { scope: source.scope } : {}),
			});
			onStatus?.(created.status);

			const status = TERMINAL.includes(created.status)
				? created.status
				: await waitFor(created.id, onStatus);
			if (status === "failed") throw new Error("Detection failed.");

			const audit = await client.detections.getAnalysis(ws, created.id);
			return { detectionId: created.id, audit };
		},

		async listForFile(fileId: string): Promise<WorkspaceDetectionSummary[]> {
			const ws = workspaceId();
			const { items } = await client.detections.listDetections(ws, {
				documentId: fileId,
				limit: 100,
			});
			// Ordering isn't guaranteed by the API, so sort newest-first ourselves.
			return items.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
		},

		async loadAnalysis(detectionId: string): Promise<Audit> {
			return client.detections.getAnalysis(workspaceId(), detectionId);
		},

		// A detection whose analysis ran no enricher has none: a 404.
		async loadIntermediates(detectionId: string): Promise<Artifacts | null> {
			try {
				return await client.detections.getIntermediates(
					workspaceId(),
					detectionId,
				);
			} catch (error) {
				if (error instanceof NvisyApiError && error.statusCode === 404)
					return null;
				throw error;
			}
		},
	};
}
