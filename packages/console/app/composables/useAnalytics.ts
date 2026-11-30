/**
 * Workspace analytics, backed by `analytics.getAnalytics`: an all-time snapshot
 * of detection health and stored-file totals, with per-status and per-kind
 * breakdowns. Range-scoped activity comes from {@link useDetectionTrend}.
 */
export function useAnalytics() {
	const { currentWorkspaceId } = useWorkspaceContext();

	const analyticsQuery = workspaceQuery(
		"analytics",
		({ client, workspaceId }) => client.analytics.getAnalytics(workspaceId),
		{
			key: () => ["analytics", currentWorkspaceId.value],
		},
	);

	return {
		analytics: analyticsQuery.data,
		isLoading: analyticsQuery.isLoading,
		error: analyticsQuery.error,
		refresh: analyticsQuery.refresh,
	};
}
