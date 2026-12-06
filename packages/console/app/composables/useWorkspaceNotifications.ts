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
	const { requireClient } = useNotifications();

	const scope = computed<AccountNotificationsQuery>(() => ({
		workspace: currentWorkspaceId.value ?? undefined,
	}));
	const scopeKey = () => currentWorkspaceId.value ?? "";
	const enabled = () =>
		!!$nvisyClient.value &&
		!!currentWorkspaceId.value &&
		!currentWorkspaceIsLocal.value;

	const unreadQuery = useQuery({
		key: () => [...UNREAD_COUNT_KEY, scopeKey()],
		query: () =>
			requireClient().notifications.getUnreadNotificationsStatus(scope.value),
		enabled,
	});
	const unreadCount = computed(() => unreadQuery.data.value?.unreadCount ?? 0);

	// Only the inbox lists them, not every page that shows the count. Always
	// stale, so opening the inbox fetches what was read since.
	const list = useCursorQuery({
		key: () => ["notifications", "list", scopeKey()],
		page: (after) =>
			requireClient().notifications.listNotifications({
				...scope.value,
				...(after && { after }),
			}),
		enabled: () => !!options.list && enabled(),
		staleTime: 0,
	});

	// Marking read changes the account's count, so the stream refreshes that.
	// The list is only marked stale: the open inbox shows what it marked read
	// itself, and opening it again fetches the read state instead of showing
	// its cached copy.
	const queryCache = useQueryCache();
	const staleList = () =>
		queryCache.invalidateQueries({ key: ["notifications", "list"] }, false);
	const markAllReadMutation = useMutation({
		mutation: () => requireClient().notifications.markAllRead(scope.value),
		onSuccess: staleList,
	});

	/** Mark one notification read. */
	async function markRead(notificationId: string) {
		await requireClient().notifications.markRead(notificationId);
		await staleList();
	}

	return {
		unreadCount,
		notifications: list.items,
		hasMore: list.hasMore,
		loadMore: list.loadMore,
		isLoadingMore: list.isLoadingMore,
		isLoading: list.isLoading,
		error: list.error,
		/** Fetch the list again (the inbox's retry). */
		load: () => list.refetch(),
		markRead,
		markAllRead: () => markAllReadMutation.mutateAsync(),
		isMarkingAllRead: markAllReadMutation.isLoading,
	};
}
