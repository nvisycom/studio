import type { ListWorkspaceDocuments } from "@nvisy/sdk/datatypes";

export interface UseDocumentsOptions {
	query?: MaybeRef<ListWorkspaceDocuments>;
	pageSize?: number;
}

/**
 * A paged list of the workspace's documents, loading more on request. The
 * operations on documents (upload, edit, delete, download) are
 * {@link useDocumentOperations}.
 */
export function useDocuments(options: UseDocumentsOptions = {}) {
	const { requireRepository, currentWorkspaceId } = useWorkspaceContext();

	const pageSize = options.pageSize ?? 50;
	const queryParams = computed<ListWorkspaceDocuments>(() => ({
		...toValue(options.query ?? {}),
	}));

	// Documents go through the repository seam, so the same list serves the
	// server (web, signed-in desktop) and the local folder (desktop, offline).
	const documentsQuery = repositoryQuery(
		"documents",
		({ repository, workspaceId }) =>
			repository.documents.listDocuments(workspaceId, {
				...queryParams.value,
				limit: pageSize,
			}),
		{
			key: () => [
				"documents",
				currentWorkspaceId.value,
				pageSize,
				JSON.stringify(queryParams.value),
			],
		},
	);

	const {
		items: documents,
		hasMore,
		loadMore,
		isLoadingMore,
	} = useCursorPagination(documentsQuery.data, (after) => {
		const { repository, workspaceId } = requireRepository();
		return repository.documents.listDocuments(workspaceId, {
			...queryParams.value,
			after,
			limit: pageSize,
		});
	});

	return {
		documents,
		isLoading: documentsQuery.isLoading,
		error: documentsQuery.error,
		loadMore,
		hasMore,
		isLoadingMore,
	};
}
