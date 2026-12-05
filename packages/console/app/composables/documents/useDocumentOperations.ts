import type {
	UpdateWorkspaceDocument,
	WorkspaceDocument,
} from "@nvisy/sdk/datatypes";

/** Outcome of a bulk download: how many saved vs failed, and whether the user
 * cancelled partway (desktop) so the caller can report accurately. */
export interface BulkDownloadResult {
	saved: number;
	failed: number;
	cancelled: boolean;
}

/**
 * What can be done to the workspace's documents: upload, edit, delete,
 * download, fetch one, and refresh every documents query. Each change marks
 * the workspace's document queries stale, so any list showing them refetches.
 * Through the repository seam, so it serves the server and a local folder alike.
 */
export function useDocumentOperations() {
	const { requireRepository, currentWorkspaceId } = useWorkspaceContext();
	const { saveBlob } = useFileDownload();
	const queryCache = useQueryCache();

	/** Refetch every documents query of the workspace (lists, groups, counts). */
	function refresh() {
		return queryCache.invalidateQueries({
			key: ["documents", currentWorkspaceId.value],
		});
	}

	const updateDocumentMutation = repositoryMutation(
		(
			{ repository, workspaceId },
			{
				documentId,
				updates,
			}: { documentId: string; updates: UpdateWorkspaceDocument },
		) => repository.documents.updateDocument(workspaceId, documentId, updates),
		{ invalidates: "documents" },
	);

	const deleteDocumentMutation = repositoryMutation(
		({ repository, workspaceId }, documentId: string) =>
			repository.documents.deleteDocument(workspaceId, documentId),
		{ invalidates: "documents" },
	);

	// Batch delete in one request, returning which ids were deleted vs skipped
	// (unknown, already gone, or held by an in-progress detection). Preferred for
	// bulk deletes over looping the single-delete mutation.
	const deleteDocumentsMutation = repositoryMutation(
		({ repository, workspaceId }, documentIds: string[]) =>
			repository.documents.deleteDocuments(workspaceId, documentIds),
		{ invalidates: "documents" },
	);

	const uploadDocumentsMutation = repositoryMutation(
		({ repository, workspaceId }, files: File[]) =>
			repository.documents.uploadDocuments(workspaceId, files),
		{ invalidates: "documents" },
	);

	// Returns whether the document was saved (always true on the web; false if
	// the user cancelled a native save panel on desktop). A fetch or write
	// failure throws — the caller decides how to surface it.
	async function downloadDocument(documentId: string, fileName: string) {
		const { repository, workspaceId } = requireRepository();
		const response = await repository.documents.downloadDocument(
			workspaceId,
			documentId,
		);
		return saveBlob(await response.blob(), fileName);
	}

	// Bulk download fetches and saves each document individually. A single
	// document's failure doesn't abort the rest (they're independent); we tally
	// failures so the caller can report them. A user cancel (desktop) does stop
	// the batch — once they dismiss the panel they don't want the remaining
	// documents' panels popping up one after another.
	async function downloadMultiple(
		documents: Pick<WorkspaceDocument, "id" | "displayName">[],
	): Promise<BulkDownloadResult> {
		let saved = 0;
		let failed = 0;
		for (const document of documents) {
			try {
				const wasSaved = await downloadDocument(
					document.id,
					document.displayName,
				);
				if (!wasSaved) return { saved, failed, cancelled: true };
				saved++;
			} catch {
				failed++;
			}
		}
		return { saved, failed, cancelled: false };
	}

	/** Fetch a single document's metadata by id (e.g. to name a preselected one). */
	async function getDocument(documentId: string) {
		const { repository, workspaceId } = requireRepository();
		return await repository.documents.getDocument(workspaceId, documentId);
	}

	return {
		refresh,
		getDocument,

		updateDocumentAsync: updateDocumentMutation.mutateAsync,
		isUpdating: updateDocumentMutation.isLoading,

		deleteDocumentAsync: deleteDocumentMutation.mutateAsync,
		deleteDocumentsAsync: deleteDocumentsMutation.mutateAsync,
		isDeleting: computed(
			() =>
				deleteDocumentMutation.isLoading.value ||
				deleteDocumentsMutation.isLoading.value,
		),

		uploadDocumentsAsync: uploadDocumentsMutation.mutateAsync,
		isUploading: uploadDocumentsMutation.isLoading,

		downloadDocument,
		downloadMultiple,
	};
}
