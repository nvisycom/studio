/**
 * The section the current page belongs to, translated: the `pageCategory` key a
 * page sets in `definePageMeta`. Undefined for a page that names none.
 */
export function usePageCategory() {
	const route = useRoute();
	const { t } = useI18n();
	return computed(() => {
		const key = route.meta.pageCategory;
		return key ? t(key) : undefined;
	});
}
