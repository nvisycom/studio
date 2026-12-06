import type { Nvisy } from "@nvisy/sdk";
import type {
	RedactionInput,
	RedactionOutput,
	RedactionProvider,
} from "./redaction";
import { redactedFileName } from "#console/utils/file";

/*
 * The server-backed redaction provider: applies the reviewer's edits to a stored
 * detection and returns the output document's id. The studio downloads it via the
 * documents endpoint.
 */

/** Build a server-backed redaction provider over an SDK client + workspace. */
export function createServerRedactionProvider(
	client: Nvisy,
	workspaceId: () => string,
): RedactionProvider {
	return {
		async produce(input: RedactionInput): Promise<RedactionOutput> {
			const ws = workspaceId();
			// Reviewer edits live on the detection (locked by `editSetRev`) and are
			// layered in when it is redacted. Set the edits we have, which also
			// clears stale ones when the reviewer made none, then redact.
			const detection = await client.detections.getDetection(
				ws,
				input.detectionId,
			);
			await client.detections.editDetection(ws, input.detectionId, {
				editSetRev: detection.editSetRev,
				edits: input.edits,
			});
			const result = await client.detections.createRedaction(
				ws,
				input.detectionId,
			);
			if (!result.outputDocumentId)
				throw new Error("The redaction produced no output file.");
			return {
				kind: "server",
				redactionId: result.id,
				redactedAt: result.createdAt,
				fileId: result.outputDocumentId,
				fileName: redactedFileName(input.name),
			};
		},

		async findLatest(
			detectionId: string,
			sourceName?: string,
		): Promise<RedactionOutput | null> {
			const { items } = await client.detections.listRedactions(
				workspaceId(),
				detectionId,
				{ limit: 1 },
			);
			const latest = items[0];
			if (!latest?.outputDocumentId) return null;
			return {
				kind: "server",
				redactionId: latest.id,
				redactedAt: latest.createdAt,
				fileId: latest.outputDocumentId,
				// Name after the source document so the download has a real name and
				// extension — the output id is opaque and has neither.
				fileName: sourceName ? redactedFileName(sourceName) : "redacted",
			};
		},
	};
}
