import type {
	CursorPagination,
	WorkspaceRedactionResult,
	WorkspaceRedactionResultPage,
	WorkspaceRedactionsQuery,
} from "@nvisy/sdk/datatypes";
import type { Repository } from "#console/repositories/types";
import { reconcileFolder } from "./documents";
import { currentRedactions } from "./redaction-records";
import { LOCAL_AUTHOR } from "./store";

/*
 * The redactions resource of the local store: the redaction records whose
 * output is still the file they wrote, checked against a fresh scan of the
 * folder. Each one names that file's record as its output document, which
 * downloads like any other.
 */

/** The local store's redactions resource, newest first. */
export function createRedactionsRepository(): Repository["redactions"] {
	return {
		listRedactions: async (
			workspaceId: string,
			query?: CursorPagination & WorkspaceRedactionsQuery,
		): Promise<WorkspaceRedactionResultPage> => {
			const documents = await reconcileFolder(workspaceId);
			const items = (await currentRedactions(workspaceId, documents))
				.filter(
					({ redaction }) =>
						(!query?.documentId || redaction.documentId === query.documentId) &&
						(!query?.detectionId ||
							redaction.detectionId === query.detectionId),
				)
				.sort((a, b) =>
					b.redaction.createdAt.localeCompare(a.redaction.createdAt),
				)
				.map(
					({ redaction, output }): WorkspaceRedactionResult => ({
						id: redaction.id,
						detectionId: redaction.detectionId,
						createdAt: redaction.createdAt,
						outputDocumentId: output.id,
						requestedBy: LOCAL_AUTHOR,
						workspaceId,
						workspaceHandle: output.workspaceHandle,
					}),
				);
			// The cursor is the id of a page's last item. One no longer listed (its
			// redaction was replaced since) ends the list rather than restarting it.
			const start = query?.after
				? items.findIndex((item) => item.id === query.after) + 1
				: 0;
			if (query?.after && start === 0) return { items: [] };
			const end = query?.limit ? start + query.limit : items.length;
			const last = items[end - 1];
			return {
				items: items.slice(start, end),
				...(end < items.length && last ? { nextCursor: last.id } : {}),
			};
		},
	};
}
