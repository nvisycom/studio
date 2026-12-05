import type {
	DocumentStage,
	ListWorkspaceDocuments,
	WorkspaceDocumentSummary,
} from "@nvisy/sdk/datatypes";

/** How many of a group's documents load at a time. */
const GROUP_PAGE_SIZE = 25;

/**
 * A group of the documents list: a stage (or stages) a document stands at, or
 * `other`, every document of a local folder, which has no stages.
 */
export type DocumentGroup =
	| "review"
	| "redact"
	| "new"
	| "failed"
	| "done"
	| "other";

type StageGroup = Exclude<DocumentGroup, "other">;

/** The stages each group lists, in the list's order. */
const GROUP_STAGES: Record<StageGroup, DocumentStage[]> = {
	review: ["in_review"],
	redact: ["detected"],
	new: ["uploaded", "detecting"],
	failed: ["failed"],
	done: ["redacted", "approved"],
};

/** One group of the documents list, as the list draws it. */
export interface DocumentGroupView {
	key: DocumentGroup;
	rows: WorkspaceDocumentSummary[];
	total: number;
	/** How many are still to load: the total less what the group has loaded,
	 * counting rows that show in another group. */
	remaining: number;
	hasMore: boolean;
	loadMore: () => void;
	isLoadingMore: boolean;
	/** Why the group couldn't load, when nothing of it loaded. */
	error: Error | null;
	retry: () => void;
}

/**
 * One group of the documents list: the documents under `params`, paged on its
 * own. `null` fetches nothing.
 */
export function useDocumentGroup(
	params: MaybeRefOrGetter<ListWorkspaceDocuments | null>,
) {
	const { requireRepository, enabled, currentWorkspaceId } =
		useWorkspaceContext();

	function list(after?: string) {
		const { repository, workspaceId } = requireRepository();
		return repository.documents.listDocuments(workspaceId, {
			...toValue(params),
			limit: GROUP_PAGE_SIZE,
			...(after && { after }),
		});
	}

	const query = useQuery({
		key: () => [
			"documents",
			currentWorkspaceId.value,
			"group",
			JSON.stringify(toValue(params)),
		],
		query: () => list(),
		enabled: () => enabled() && toValue(params) !== null,
	});

	const { items, hasMore, loadMore, isLoadingMore } =
		useCursorPagination<WorkspaceDocumentSummary>(query.data, list);

	return {
		documents: items,
		hasMore,
		loadMore,
		isLoadingMore,
		/** Whether the group applies and its first page hasn't loaded. */
		isPending: computed(
			() => toValue(params) !== null && query.isPending.value,
		),
		/** Why the group couldn't load, when nothing of it loaded. */
		error: computed(() => (query.data.value ? null : query.error.value)),
		retry: () => query.refetch(),
	};
}

/**
 * The documents list, grouped by where each stands: one paged query per stage
 * group, the tab (the query's `stage`) narrowing which fetch. A local folder's
 * documents have no stages, so they're one `other` group. `groups` are the ones
 * to draw (those with documents, or that failed to load); `documents` is every
 * document loaded across them.
 */
export function useDocumentGroups(
	query: MaybeRefOrGetter<ListWorkspaceDocuments>,
) {
	const { currentWorkspaceIsLocal } = useWorkspaces();

	// The filters every group shares, and the stages the tab allows.
	const filters = computed<ListWorkspaceDocuments>(() => {
		const { stage: _tab, ...rest } = toValue(query);
		return rest;
	});
	function paramsFor(group: StageGroup): ListWorkspaceDocuments | null {
		if (currentWorkspaceIsLocal.value) return null;
		const tab = toValue(query).stage;
		const stage = GROUP_STAGES[group].filter((s) => !tab || tab.includes(s));
		return stage.length ? { ...filters.value, stage } : null;
	}

	// Each group's size, from one count of every stage (shared with the tabs).
	const { countOf } = useDocumentStageCounts(filters);

	// One query per group, fixed in number (composables can't be called in a
	// loop over reactive data); a group that doesn't apply fetches nothing.
	const all = {
		review: useDocumentGroup(() => paramsFor("review")),
		redact: useDocumentGroup(() => paramsFor("redact")),
		new: useDocumentGroup(() => paramsFor("new")),
		failed: useDocumentGroup(() => paramsFor("failed")),
		done: useDocumentGroup(() => paramsFor("done")),
		other: useDocumentGroup(() =>
			currentWorkspaceIsLocal.value ? filters.value : null,
		),
	} satisfies Record<DocumentGroup, ReturnType<typeof useDocumentGroup>>;
	const keys = Object.keys(all) as DocumentGroup[];

	// Each group is its own snapshot, so a document that moved stage between two
	// reads can be in both. It shows once, in the group of its newest copy.
	const home = computed(() => {
		const newest = new Map<string, { key: DocumentGroup; updatedAt: string }>();
		for (const key of keys) {
			for (const row of all[key].documents.value) {
				const seen = newest.get(row.id);
				if (!seen || row.updatedAt > seen.updatedAt)
					newest.set(row.id, { key, updatedAt: row.updatedAt });
			}
		}
		return newest;
	});

	const groups = computed<DocumentGroupView[]>(() =>
		keys
			.map((key) => {
				const group = all[key];
				const stage = key === "other" ? undefined : paramsFor(key)?.stage;
				const total = (stage && countOf(stage)) ?? group.documents.value.length;
				return {
					key,
					rows: group.documents.value.filter(
						(row) => home.value.get(row.id)?.key === key,
					),
					total,
					remaining: Math.max(0, total - group.documents.value.length),
					hasMore: group.hasMore.value,
					loadMore: group.loadMore,
					isLoadingMore: group.isLoadingMore.value,
					error: group.error.value,
					retry: group.retry,
				};
			})
			.filter((group) => group.rows.length > 0 || group.error),
	);

	return {
		groups,
		documents: computed(() => groups.value.flatMap((group) => group.rows)),
		/** Whether a group that applies is still loading its first page. */
		isLoading: computed(() => keys.some((key) => all[key].isPending.value)),
	};
}
