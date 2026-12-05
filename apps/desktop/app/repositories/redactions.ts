import type {
	CursorPagination,
	WorkspaceRedactionResult,
	WorkspaceRedactionResultPage,
	WorkspaceRedactionsQuery,
} from "@nvisy/sdk/datatypes";
import type { Repository } from "#console/repositories/types";
import { LOCAL_AUTHOR, reconcileFolder } from "./documents";
import { currentOutputs } from "./runs";

/*
 * The redactions resource of the local store. A local run keeps only its latest
 * redaction (its saved output), and every run of a document writes the same
 * file beside it, so a run's redaction is listed only while that file is still
 * the one it wrote, checked against a fresh scan of the folder. Each one names
 * that file's record as its output document, which downloads like any other.
 */

/** The local store's redactions resource, newest first. */
export function createRedactionsRepository(): Repository["redactions"] {
	return {
		listRedactions: async (
			workspaceId: string,
			query?: CursorPagination & WorkspaceRedactionsQuery,
		): Promise<WorkspaceRedactionResultPage> => {
			const records = await reconcileFolder(workspaceId);
			const items = (await currentOutputs(workspaceId, records))
				.filter(
					({ run }) =>
						(!query?.documentId || run.fileId === query.documentId) &&
						(!query?.detectionId || run.id === query.detectionId),
				)
				.sort((a, b) => b.output.redactedAt.localeCompare(a.output.redactedAt))
				.map(
					({ run, output, file }): WorkspaceRedactionResult => ({
						id: run.id,
						detectionId: run.id,
						createdAt: output.redactedAt,
						outputDocumentId: file.id,
						requestedBy: LOCAL_AUTHOR,
						workspaceId,
						workspaceHandle: file.workspaceHandle,
					}),
				);
			return { items: query?.limit ? items.slice(0, query.limit) : items };
		},
	};
}
