/**
 * A section of the picker list. `key` is a stable identity (distinct from the
 * display `label`, which is locale text); `label` is undefined for the
 * uncategorized bucket.
 */
export interface LabelSection {
	key: string;
	label?: string;
	items: { id: string }[];
}

/**
 * The option list shared by the label pickers: the catalogue grouped by
 * category, uncategorized last, and a name resolver. Only the id is used to
 * render each item; the name resolves via `labelName`.
 */
export function useLabelOptions() {
	const { labelsByCategory, labelName, isLoading } = useLabels();

	const sections = computed<LabelSection[]>(() =>
		Object.entries(labelsByCategory.value)
			.sort(([a], [b]) => {
				if (!a) return 1;
				if (!b) return -1;
				return a.localeCompare(b);
			})
			.map(([category, items]) => ({
				key: category ? `cat:${category}` : "uncategorized",
				label: category || undefined,
				items,
			})),
	);

	return { sections, labelName, isLoading };
}
