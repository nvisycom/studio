import type {
	DocumentStage,
	ListWorkspaceDocuments,
	WorkspaceDocumentSummary,
} from "@nvisy/sdk/datatypes";

/** How many of a group's documents load at a time. */
const GROUP_PAGE_SIZE = 25;

/**
 * One group of the documents list: the originals at `stages`, under the
 * list's other filters, paged on its own. A group with no stages (one the
 * current tab excludes) fetches nothing. Its size comes from the stage counts.
 */
export function useDocumentGroup(
	stages: MaybeRefOrGetter<DocumentStage[]>,
	filters: MaybeRefOrGetter<ListWorkspaceDocuments>,
) {
	const { requireRepository, enabled, currentWorkspaceId } =
		useWorkspaceContext();

	const params = computed<ListWorkspaceDocuments>(() => ({
		...toValue(filters),
		stage: toValue(stages),
	}));

	const query = useQuery({
		key: () => [
			"documents",
			currentWorkspaceId.value,
			"group",
			JSON.stringify(params.value),
		],
		query: () => {
			const { repository, workspaceId } = requireRepository();
			return repository.documents.listDocuments(workspaceId, {
				...params.value,
				limit: GROUP_PAGE_SIZE,
			});
		},
		enabled: () => enabled() && toValue(stages).length > 0,
	});

	const { items, hasMore, loadMore, isLoadingMore } =
		useCursorPagination<WorkspaceDocumentSummary>(query.data, (after) => {
			const { repository, workspaceId } = requireRepository();
			return repository.documents.listDocuments(workspaceId, {
				...params.value,
				after,
				limit: GROUP_PAGE_SIZE,
			});
		});

	return {
		documents: items,
		hasMore,
		loadMore,
		isLoadingMore,
		isPending: query.isPending,
	};
}
