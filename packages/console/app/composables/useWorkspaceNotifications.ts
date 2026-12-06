import type { AccountNotificationsQuery } from "@nvisy/sdk/datatypes";

/**
 * The current workspace's notifications: its unread count, the list (paged, for
 * the inbox, which passes `list`), and marking them read. The account's live
 * stream (`useNotifications`) marks the count stale whenever anything changes,
 * so it refreshes then instead of polling. Notifications live on the server, so
 * a local workspace has none.
 */
export function useWorkspaceNotifications(options: { list?: boolean } = {}) {
	const { $nvisyClient } = useNuxtApp();
	const { currentWorkspaceId, currentWorkspaceIsLocal } = useWorkspaces();
	// Opens the account's stream, which keeps the count below fresh.
	useNotifications();

	function requireClient() {
		const client = $nvisyClient.value;
		if (!client) throw new Error("Not authenticated");
		return client;
	}

	const scope = computed<AccountNotificationsQuery>(() => ({
		workspace: currentWorkspaceId.value ?? undefined,
	}));
	const workspaceKey = () => currentWorkspaceId.value ?? "";
	const enabled = () =>
		!!$nvisyClient.value &&
		!!currentWorkspaceId.value &&
		!currentWorkspaceIsLocal.value;

	const unreadQuery = useQuery({
		key: () => [...UNREAD_COUNT_KEY, workspaceKey()],
		query: () =>
			requireClient().notifications.getUnreadNotificationsStatus(scope.value),
		enabled,
	});
	const unreadCount = computed(() => unreadQuery.data.value?.unreadCount ?? 0);

	// Only the inbox lists them, not every page that shows the count. Always
	// stale, so opening the inbox fetches what was read since.
	const listQuery = useQuery({
		key: () => ["notifications", "list", workspaceKey()],
		query: () => requireClient().notifications.listNotifications(scope.value),
		enabled: () => !!options.list && enabled(),
		staleTime: 0,
	});
	const {
		items: notifications,
		hasMore,
		loadMore,
		isLoadingMore,
	} = useCursorPagination(listQuery.data, (after) =>
		requireClient().notifications.listNotifications({ ...scope.value, after }),
	);

	// Marking read changes the account's count, so the stream refreshes this one.
	const markAllReadMutation = useMutation({
		mutation: () => requireClient().notifications.markAllRead(scope.value),
	});

	/** Mark one notification read. */
	function markRead(notificationId: string) {
		return requireClient().notifications.markRead(notificationId);
	}

	return {
		unreadCount,
		notifications,
		hasMore,
		loadMore,
		isLoadingMore,
		isLoading: listQuery.isLoading,
		error: listQuery.error,
		/** Fetch the list again (the inbox's retry). */
		load: () => listQuery.refetch(),
		markRead,
		markAllRead: () => markAllReadMutation.mutateAsync(),
		isMarkingAllRead: markAllReadMutation.isLoading,
	};
}
