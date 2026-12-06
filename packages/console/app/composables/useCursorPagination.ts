import type { Ref } from "vue";

/** A single page of a cursor-paginated list. */
export interface Page<T> {
	items: T[];
	nextCursor?: string;
}

/**
 * Cursor pagination over a list query. The base query owns page one; this
 * accumulates further pages and exposes the combined list, resetting whenever
 * the base page changes (e.g. a filter change refetches). Deriving the cursor
 * from the page result keeps it out of the query body as a side effect.
 *
 * @param source - The base query's data ref (its first `Page`).
 * @param loadPage - Fetches a page after the given cursor.
 */
export function useCursorPagination<T>(
	source: Ref<Page<T> | undefined>,
	loadPage: (after: string) => Promise<Page<T>>,
) {
	// Items fetched beyond the first page, and the cursor after the latest of
	// those pages: `null` until one loads, `undefined` once the list ends.
	const extraPages = ref<T[]>([]) as Ref<T[]>;
	const extraCursor = ref<string | null | undefined>(null);

	// Reset the accumulator whenever the base page changes (filter/refetch).
	watch(source, () => {
		extraPages.value = [];
		extraCursor.value = null;
	});

	const items = computed<T[]>(() => [
		...(source.value?.items ?? []),
		...extraPages.value,
	]);

	// The active cursor is the extra pages' once one has loaded (even an empty
	// one), otherwise the base page's.
	const cursor = computed(() =>
		extraCursor.value === null ? source.value?.nextCursor : extraCursor.value,
	);
	const hasMore = computed(() => !!cursor.value);
	const isLoadingMore = ref(false);

	async function loadMore() {
		if (!cursor.value || isLoadingMore.value) return;
		isLoadingMore.value = true;
		// A page requested before the base page changed belongs to the old list.
		const base = source.value;
		try {
			const page = await loadPage(cursor.value);
			if (source.value !== base) return;
			extraPages.value = [...extraPages.value, ...page.items];
			extraCursor.value = page.nextCursor;
		} finally {
			isLoadingMore.value = false;
		}
	}

	return { items, hasMore, isLoadingMore, loadMore };
}
