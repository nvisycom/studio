import { type Nvisy, NvisyApiError } from "@nvisy/sdk";
import type {
	Artifacts,
	PartEntity,
	ReportSummary,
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
 * until it settles, then fetches its entities. `listForFile` returns the file's
 * detections (the switcher list), `loadReport` a chosen one's entities,
 * `loadEntity` one entity's trail, `downloadReport` the full report and
 * `loadIntermediates` its enrichment intermediates. It needs the active
 * workspace id, captured per call.
 */

/** States that settle a detection — its report is ready at "complete". */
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
				...(source.hiddenContent
					? { hiddenContent: source.hiddenContent }
					: {}),
			});
			onStatus?.(created.status);

			const status = TERMINAL.includes(created.status)
				? created.status
				: await waitFor(created.id, onStatus);
			if (status === "failed") throw new Error("Detection failed.");

			const report = await client.detections.listEntities(ws, created.id);
			return { detectionId: created.id, report };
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

		loadReport(detectionId: string): Promise<ReportSummary> {
			return client.detections.listEntities(workspaceId(), detectionId);
		},

		loadEntity(detectionId: string, entityId: string): Promise<PartEntity> {
			return client.detections.getEntity(workspaceId(), detectionId, entityId);
		},

		async downloadReport(
			detectionId: string,
			format: "json" | "csv",
		): Promise<Blob> {
			const response = await client.detections.downloadReport(
				workspaceId(),
				detectionId,
				{ format },
			);
			return response.blob();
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
