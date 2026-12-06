import type {
	CountWorkspaceDocumentStages,
	DocumentStage,
	WorkspaceDocumentStageCounts,
} from "@nvisy/sdk/datatypes";

/** Each stage's field in the counts. */
const COUNT_FIELD: Record<DocumentStage, keyof WorkspaceDocumentStageCounts> = {
	uploaded: "uploaded",
	detecting: "detecting",
	failed: "failed",
	detected: "detected",
	in_review: "inReview",
	redacted: "redacted",
	approved: "approved",
};

/** Every stage, for a count over all of them. */
export const ALL_STAGES = Object.keys(COUNT_FIELD) as DocumentStage[];

/**
 * How many of the workspace's originals stand at each stage, under the list's
 * filters: the counts on the Documents tabs and groups, in one request. Stages
 * are the server's (a local workspace's documents have none), so a local
 * workspace fetches nothing.
 */
export function useDocumentStageCounts(
	filters: MaybeRefOrGetter<CountWorkspaceDocumentStages>,
) {
	const { enabled, currentWorkspaceId } = useWorkspaceContext();
	const { currentWorkspaceIsLocal } = useWorkspaces();
	const params = computed(() => toValue(filters));

	const query = workspaceQuery(
		"documents",
		({ client, workspaceId }) =>
			client.documents.countDocumentStages(workspaceId, params.value),
		{
			key: () => [
				"documents",
				currentWorkspaceId.value,
				"stages",
				JSON.stringify(params.value),
			],
			enabled: () => enabled() && !currentWorkspaceIsLocal.value,
		},
	);

	/** How many stand at any of `stages`, or `null` until the counts load. */
	function countOf(stages: DocumentStage[]): number | null {
		const counts = query.data.value;
		if (!counts) return null;
		return stages.reduce((sum, stage) => sum + counts[COUNT_FIELD[stage]], 0);
	}

	return { countOf };
}
