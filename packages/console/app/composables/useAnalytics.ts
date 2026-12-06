/**
 * Workspace analytics, backed by `analytics.getAnalytics`: an all-time snapshot
 * of detection health and stored-file totals, with per-status and per-kind
 * breakdowns. Range-scoped activity comes from {@link useDetectionTrend}.
 */
export function useAnalytics() {
	const analyticsQuery = workspaceQuery(
		"analytics",
		({ client, workspaceId }) => client.analytics.getAnalytics(workspaceId),
	);

	return {
		analytics: analyticsQuery.data,
		isLoading: analyticsQuery.isLoading,
		error: analyticsQuery.error,
		refresh: analyticsQuery.refresh,
	};
}
