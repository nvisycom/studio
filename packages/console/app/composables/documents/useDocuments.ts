import type { ListWorkspaceDocuments } from "@nvisy/sdk/datatypes";

export interface UseDocumentsOptions {
	query?: MaybeRef<ListWorkspaceDocuments>;
	pageSize?: number;
}

/**
 * The first page of the workspace's documents under `query`, for a short list
 * or a picker. The documents page pages its groups through
 * {@link useDocumentGroups}; the operations on documents are
 * {@link useDocumentOperations}.
 */
export function useDocuments(options: UseDocumentsOptions = {}) {
	const pageSize = options.pageSize ?? 50;

	const documentsQuery = repositoryQuery(
		"documents",
		({ repository, workspaceId }) =>
			repository.documents.listDocuments(workspaceId, {
				...toValue(options.query),
				limit: pageSize,
			}),
		{
			extraKey: () => [
				"first",
				pageSize,
				JSON.stringify(toValue(options.query) ?? {}),
			],
		},
	);

	return {
		documents: computed(() => documentsQuery.data.value?.items ?? []),
		isLoading: documentsQuery.isLoading,
		error: documentsQuery.error,
		refresh: documentsQuery.refresh,
	};
}
