import type { EntryKey } from "@pinia/colada";
import type { CursorPage } from "#console/utils/pagination";

/** What {@link useCursorQuery} fetches, and when. */
interface CursorQueryOptions<P extends CursorPage<unknown>> {
	key: () => EntryKey;
	/** Fetches the page after `after`, or the first one when it's `undefined`. */
	page: (after: string | undefined) => Promise<P>;
	enabled?: () => boolean;
	staleTime?: number;
}

/**
 * A cursor-paged list as one query: every page loaded so far, cached together
 * under the list's key. A refetch reloads each loaded page, so the list keeps
 * its length; a different key starts again from the first page. `loadMore`
 * rejects when its page fails, and the failure stays as `loadMoreError` until
 * the next try or the list's next successful load.
 */
export function useCursorQuery<P extends CursorPage<unknown>>(
	options: CursorQueryOptions<P>,
) {
	const queryCache = useQueryCache();
	const query = useInfiniteQuery({
		key: options.key,
		query: async ({ pageParam, signal }) => {
			const page = await options.page(pageParam);
			// A fetch is aborted when its list is left mid-way (a filter changed);
			// pages fetched after that read the new filters, so none of it is kept
			// under this key.
			signal.throwIfAborted();
			return page;
		},
		initialPageParam: undefined as string | undefined,
		getNextPageParam: (last) => last.nextCursor,
		enabled: () => options.enabled?.() ?? true,
		// Only when set: an explicit `undefined` would replace colada's default
		// and the list would never go stale.
		...(options.staleTime !== undefined && { staleTime: options.staleTime }),
	});

	const items = computed(
		() =>
			(query.data.value?.pages ?? []).flatMap(
				(page) => page.items,
			) as P["items"],
	);

	// The list a "load more" is running for, so a list switched to meanwhile
	// isn't shown as loading more, nor given the old one's failure.
	const listId = () => JSON.stringify(options.key());
	const loadingMoreFor = ref<string | null>(null);
	const failedFor = ref<{ list: string; error: Error } | null>(null);
	const isLoadingMore = computed(() => loadingMoreFor.value === listId());

	/**
	 * Colada keeps a failed next-page load as the entry's next fetch, so an
	 * invalidation (after a delete, say) would retry that page instead of
	 * reloading the list. Clearing it makes every fetch but `loadMore`'s reload
	 * the loaded pages; `loadMore` asks for the next page itself. This is
	 * colada's untyped `nextPageIndicator` entry extension.
	 */
	function forgetFailedPage(key: EntryKey) {
		const ext = queryCache.get(key)?.ext as
			| { nextPageIndicator?: number }
			| undefined;
		if (ext) ext.nextPageIndicator = 0;
	}

	// A later load of the same list that lands (an invalidation reloading it,
	// say) clears the failure, so it isn't reported after recovery.
	watch(
		() => query.data.value,
		() => {
			if (failedFor.value?.list === listId() && !isLoadingMore.value)
				failedFor.value = null;
		},
	);

	async function loadMore() {
		if (!query.hasNextPage.value || isLoadingMore.value) return;
		const key = options.key();
		const list = listId();
		loadingMoreFor.value = list;
		failedFor.value = null;
		try {
			await query.loadNextPage({ throwOnError: true });
		} catch (error) {
			forgetFailedPage(key);
			if (listId() === list)
				failedFor.value = {
					list,
					error: error instanceof Error ? error : new Error(String(error)),
				};
			throw error;
		} finally {
			if (loadingMoreFor.value === list) loadingMoreFor.value = null;
		}
	}

	return {
		items,
		/** The first page, for what a list reports beside its items (a total). */
		firstPage: computed<P | undefined>(() => query.data.value?.pages[0]),
		hasMore: computed(() => query.hasNextPage.value),
		loadMore,
		isLoadingMore,
		loadMoreError: computed(() =>
			failedFor.value?.list === listId() ? failedFor.value.error : null,
		),
		/** Whether its first page hasn't loaded yet. */
		isPending: query.isPending,
		/** Whether it is fetching, other than loading more. */
		isLoading: computed(() => query.isLoading.value && !isLoadingMore.value),
		/** Why the list couldn't load, when none of it has. */
		error: computed(() => (query.data.value ? null : query.error.value)),
		refetch: () => query.refetch(),
		refresh: () => query.refresh(),
	};
}
