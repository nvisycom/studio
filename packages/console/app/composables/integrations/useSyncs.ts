import type { SyncStatus } from "@nvisy/sdk/datatypes";

/**
 * Workspace-wide connection sync history, backed by
 * `syncs.listWorkspaceSyncs`. Supports server-side status filtering and cursor
 * pagination across every connection in the workspace.
 */
export function useSyncs(options?: { status?: Ref<SyncStatus | undefined> }) {
	const status = options?.status ?? ref<SyncStatus | undefined>(undefined);

	const syncsQuery = workspaceCursorQuery(
		"syncs",
		({ client, workspaceId }, after) =>
			client.syncs.listWorkspaceSyncs(workspaceId, {
				status: status.value,
				...(after && { after }),
			}),
		{ extraKey: () => [status.value ?? "all"] },
	);

	const cancelSyncMutation = workspaceMutation(
		(
			{ client, workspaceId },
			{ connectionId, syncId }: { connectionId: string; syncId: string },
		) => client.syncs.cancelSync(workspaceId, connectionId, syncId),
		{ invalidates: "syncs" },
	);

	return {
		syncs: syncsQuery.items,
		isLoading: syncsQuery.isLoading,
		error: syncsQuery.error,
		refresh: syncsQuery.refresh,
		status,
		hasMore: syncsQuery.hasMore,
		loadMore: syncsQuery.loadMore,
		isLoadingMore: syncsQuery.isLoadingMore,

		cancelSync: cancelSyncMutation.mutate,
		cancelSyncAsync: cancelSyncMutation.mutateAsync,
		isCancelling: cancelSyncMutation.isLoading,
	};
}
