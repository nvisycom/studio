import type {
	CountWorkspaceDocumentStages,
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
export const GROUP_STAGES: Record<StageGroup, DocumentStage[]> = {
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
	/** How many the group holds, or `null` while that isn't known. Never fewer
	 * than the rows it shows. */
	total: number | null;
	/** How many are still to load, or `null` when the count can't say: it is
	 * missing, or older than the rows already loaded. */
	remaining: number | null;
	hasMore: boolean;
	loadMore: () => Promise<void>;
	isLoadingMore: boolean;
	/** Why the last "show more" failed, until it's tried again. */
	loadMoreError: Error | null;
	/** Why the group couldn't load, when nothing of it loaded. */
	error: Error | null;
	retry: () => void;
}

/**
 * One group of the documents list: the documents under `params`, paged on its
 * own. `null` fetches nothing. Keyed by the group too, so groups that fetch
 * nothing never share a cache entry.
 */
export function useDocumentGroup(
	group: DocumentGroup,
	params: MaybeRefOrGetter<ListWorkspaceDocuments | null>,
) {
	const query = repositoryCursorQuery(
		"documents",
		({ repository, workspaceId }, after) =>
			repository.documents.listDocuments(workspaceId, {
				...toValue(params),
				limit: GROUP_PAGE_SIZE,
				...(after && { after }),
			}),
		{
			extraKey: () => ["group", group, JSON.stringify(toValue(params))],
			enabled: () => toValue(params) !== null,
		},
	);

	return {
		documents: query.items,
		hasMore: query.hasMore,
		// A failure shows on the group, as `loadMoreError`.
		loadMore: () => query.loadMore().catch(() => {}),
		isLoadingMore: query.isLoadingMore,
		loadMoreError: query.loadMoreError,
		/** Whether the group applies and its first page hasn't loaded. */
		isPending: computed(
			() => toValue(params) !== null && query.isPending.value,
		),
		error: query.error,
		retry: () => query.refetch(),
	};
}

/**
 * The documents list, grouped by where each stands: one paged query per stage
 * group under the shared `filters`, with `stages` (the tab's, `null` for all)
 * narrowing which groups fetch. A local folder's documents have no stages, so
 * they're one `other` group. `groups` are the ones to draw (those with
 * documents, or that failed to load); `documents` is every document loaded
 * across them.
 */
export function useDocumentGroups(
	filters: MaybeRefOrGetter<CountWorkspaceDocumentStages>,
	stages: MaybeRefOrGetter<DocumentStage[] | null>,
) {
	const { currentWorkspaceIsLocal } = useWorkspaces();

	function paramsFor(group: StageGroup): ListWorkspaceDocuments | null {
		if (currentWorkspaceIsLocal.value) return null;
		const tab = toValue(stages);
		const stage = GROUP_STAGES[group].filter((s) => !tab || tab.includes(s));
		return stage.length ? { ...toValue(filters), stage } : null;
	}

	// Each group's size, from one count of every stage (shared with the tabs).
	// The count and a group's rows are separate reads, so either can be the
	// older. Without a count, a group fully loaded counts itself.
	const { countOf } = useDocumentStageCounts(filters);
	function countFor(key: DocumentGroup): number | null {
		const group = all[key];
		const stage = key === "other" ? undefined : paramsFor(key)?.stage;
		const counted = stage ? countOf(stage) : null;
		if (counted !== null) return counted;
		return group.hasMore.value ? null : group.documents.value.length;
	}

	// One query per group, fixed in number (composables can't be called in a
	// loop over reactive data); a group that doesn't apply fetches nothing.
	const all = {
		review: useDocumentGroup("review", () => paramsFor("review")),
		redact: useDocumentGroup("redact", () => paramsFor("redact")),
		new: useDocumentGroup("new", () => paramsFor("new")),
		failed: useDocumentGroup("failed", () => paramsFor("failed")),
		done: useDocumentGroup("done", () => paramsFor("done")),
		other: useDocumentGroup("other", () =>
			currentWorkspaceIsLocal.value ? toValue(filters) : null,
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
				const rows = group.documents.value.filter(
					(row) => home.value.get(row.id)?.key === key,
				);
				const count = countFor(key);
				const left =
					count === null ? null : count - group.documents.value.length;
				return {
					key,
					rows,
					total: count === null ? null : Math.max(count, rows.length),
					remaining: left !== null && left > 0 ? left : null,
					hasMore: group.hasMore.value,
					loadMore: group.loadMore,
					isLoadingMore: group.isLoadingMore.value,
					loadMoreError: group.loadMoreError.value,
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
