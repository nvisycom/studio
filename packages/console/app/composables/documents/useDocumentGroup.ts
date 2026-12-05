import type {
	DocumentStage,
	ListWorkspaceDocuments,
	WorkspaceDocumentSummary,
} from "@nvisy/sdk/datatypes";

/** How many of a group's documents load at a time. */
const GROUP_PAGE_SIZE = 25;

/**
 * One group of the documents list: the originals at `stages`, under the
 * list's other filters, paged on its own with the server's total. A group with
 * no stages (one the current tab excludes) fetches nothing.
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
				includeCount: true,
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
		/** The group's size on the server; what's loaded, where none is given. */
		total: computed(() => query.data.value?.total ?? items.value.length),
		hasMore,
		loadMore,
		isLoadingMore,
		isPending: query.isPending,
	};
}
