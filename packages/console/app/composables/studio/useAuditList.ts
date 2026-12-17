import { refDebounced } from "@vueuse/core";
import type { Ref } from "vue";
import {
	type EntityCluster,
	type Placement,
	clusterItems,
} from "#console/composables/studio/useEntities";
import type {
	StudioCategorizedGroup,
	StudioEntityView,
} from "#console/composables/studio/useStudioEntities";
import type { ConfidenceLevel } from "#console/composables/useConfidenceFormat";

/**
 * A group of the audit list under its header: a label's findings, or a page's
 * when grouping by page. It's shaped like a one-label category (`section`), so
 * the category's bulk redact/keep helpers act on it.
 */
export interface ListGroup {
	key: string;
	/** The label's id, or "" for a page's group. */
	label: string;
	/** The label's category, for its dot; unset for a page's group. */
	category?: string | null;
	name: string;
	count: number;
	clusters: EntityCluster<StudioEntityView>[];
	section: StudioCategorizedGroup;
}

/** The confidence levels, surest first, as the filter offers them. */
export const CONFIDENCE_LEVELS: ConfidenceLevel[] = [3, 2, 1];

/** The 1-based page a finding is on, for a paginated document. */
export function pageOf(entity: StudioEntityView): number | undefined {
	return entity.modality === "text" || entity.modality === "image"
		? entity.page
		: undefined;
}

/** Add a value to a set held in a ref, or take it out. */
export function toggleIn<T>(set: Ref<Set<T>>, value: T) {
	const next = new Set(set.value);
	if (!next.delete(value)) next.add(value);
	set.value = next;
}

/**
 * The next (1) or previous (-1) of `items` whose mark can be revealed, from the
 * focused one, wrapping around; with none of them focused, the first or the
 * last. Undefined when none can be revealed, or the step lands on the focused
 * one (focusing it again would clear it).
 */
export function nextOccurrence(
	items: StudioEntityView[],
	focused: string | null | undefined,
	direction: 1 | -1,
): string | undefined {
	const revealable = items.filter((e) => e.reveal === "mark");
	if (!revealable.length) return undefined;
	const current = revealable.findIndex((e) => e.id === focused);
	const index =
		current < 0
			? direction > 0
				? 0
				: revealable.length - 1
			: (current + direction + revealable.length) % revealable.length;
	const target = revealable[index]?.id;
	return target === focused ? undefined : target;
}

/** Two findings on one page in the order they're read: by position on it. */
function readingOrder(a: StudioEntityView, b: StudioEntityView): number {
	if (a.modality === "text" && b.modality === "text") return a.start - b.start;
	if (a.modality === "image" && b.modality === "image")
		return a.box.minY - b.box.minY || a.box.minX - b.box.minX;
	return 0;
}

export interface AuditListOptions {
	/** The findings by category, label, and cluster. */
	categorizedGroups: () => StudioCategorizedGroup[];
	/** What the reviewer added, listed apart. */
	added: () => StudioEntityView[] | undefined;
	/** The pages on screen, for a paginated document. */
	visiblePages: () => number[] | null | undefined;
	/** The open file, whose change clears the filters. */
	fileId: () => string | null;
	/** The value a finding shows, which the search reads. */
	findingValue: (entity: StudioEntityView) => string;
}

/**
 * What the audit list shows and how the reviewer narrows it: a search over
 * values and labels; confidence levels, placements and labels left out (every
 * one is shown until it's unticked); which pages it covers; and whether it's
 * grouped by label or by page. Another document starts unfiltered.
 */
export function useAuditList(options: AuditListOptions) {
	const { t } = useI18n();
	const { labelName } = useLabels();

	/** Every label's group, in category order. */
	const allLabelGroups = computed<ListGroup[]>(() =>
		options.categorizedGroups().flatMap((section) =>
			section.labels.map((group) => ({
				key: `${section.category ?? ""}:${group.label}`,
				label: group.label,
				category: section.category,
				name: group.name,
				count: group.clusters.reduce((n, c) => n + c.items.length, 0),
				clusters: group.clusters,
				section: { ...section, labels: [group] } as StudioCategorizedGroup,
			})),
		),
	);

	/** Every finding, in list order. */
	const allFindings = computed(() =>
		allLabelGroups.value.flatMap((group) =>
			group.clusters.flatMap((cluster) => cluster.items),
		),
	);

	const search = ref("");
	const excludedLevels = ref<Set<ConfidenceLevel>>(new Set());
	const excludedPlacements = ref<Set<Placement>>(new Set());
	const excludedLabels = ref<Set<string>>(new Set());
	/** Which pages the list covers: all of them, or those on screen. */
	const pageScope = ref<"all" | "screen">("all");
	/** How the list groups findings: by label (catalog order) or by page
	 *  (reading order). */
	const groupBy = ref<"label" | "page">("label");

	/** Every placement the detection has findings in, with how many, in a fixed
	 *  order; the filter offers these, and only when there's more than one. */
	const placementCounts = computed(() => {
		const counts = new Map<Placement, number>();
		for (const item of allFindings.value)
			counts.set(item.placement, (counts.get(item.placement) ?? 0) + 1);
		return (["page", "hidden", "embedded"] as const).flatMap((placement) => {
			const count = counts.get(placement);
			return count ? [{ placement, count }] : [];
		});
	});

	/** How many findings there are in all, for the "all pages" option's count. */
	const totalCount = computed(() => allFindings.value.length);

	/** The pages on screen, for a paginated document. */
	const visiblePageSet = computed(() => {
		const pages = options.visiblePages();
		return pages ? new Set(pages) : null;
	});

	/** How many findings sit on the pages on screen, for that option's count. */
	const onScreenCount = computed(() => {
		const pages = visiblePageSet.value;
		if (!pages) return 0;
		return allFindings.value.filter((item) => {
			const page = pageOf(item);
			return page != null && pages.has(page);
		}).length;
	});

	/** The pages a finding must be on, when the list keeps to those on screen. */
	const pagesOnScreen = computed(() =>
		pageScope.value === "screen" ? visiblePageSet.value : null,
	);

	/** How many menu filters are on, for the filter button's badge. */
	const menuFilterCount = computed(
		() =>
			excludedLevels.value.size +
			excludedPlacements.value.size +
			excludedLabels.value.size +
			(pagesOnScreen.value ? 1 : 0),
	);

	// The search, once typing pauses: every keystroke would refilter every finding.
	const settledSearch = refDebounced(search, 150);
	const query = computed(() => settledSearch.value.trim().toLocaleLowerCase());

	const filtering = computed(() => !!query.value || menuFilterCount.value > 0);

	function clearMenuFilters() {
		excludedLevels.value = new Set();
		excludedPlacements.value = new Set();
		excludedLabels.value = new Set();
		pageScope.value = "all";
	}

	function clearFilters() {
		search.value = "";
		clearMenuFilters();
	}

	watch(options.fileId, clearFilters);

	/** Whether a finding passes the search, the confidence levels, the placements
	 *  and the pages on screen (the label filter acts on whole groups). */
	function matches(entity: StudioEntityView): boolean {
		if (excludedLevels.value.has(confidenceLevel(entity.confidence)))
			return false;
		if (excludedPlacements.value.has(entity.placement)) return false;
		const pages = pagesOnScreen.value;
		if (pages) {
			const page = pageOf(entity);
			if (page == null || !pages.has(page)) return false;
		}
		const q = query.value;
		return (
			!q ||
			options.findingValue(entity).toLocaleLowerCase().includes(q) ||
			labelName(entity.label).toLocaleLowerCase().includes(q)
		);
	}

	/**
	 * Every label's group or, while filtering, each one cut down to the findings
	 * that match, with emptied clusters and groups dropped. Counts and the bulk
	 * redact/keep checkboxes then act on what's shown.
	 */
	const labelGroups = computed<ListGroup[]>(() => {
		if (!filtering.value) return allLabelGroups.value;
		return allLabelGroups.value.flatMap((group) => {
			const [label] = group.section.labels;
			if (!label || excludedLabels.value.has(group.label)) return [];
			const clusters = group.clusters.flatMap((cluster) => {
				const items = cluster.items.filter(matches);
				const lead = items[0];
				if (!lead) return [];
				return [
					items.length === cluster.items.length
						? cluster
						: { ...cluster, lead, items },
				];
			});
			if (!clusters.length) return [];
			const items = clusters.flatMap((cluster) => cluster.items);
			return [
				{
					...group,
					count: items.length,
					clusters,
					section: {
						...group.section,
						count: items.length,
						labels: [{ ...label, items, clusters }],
					},
				},
			];
		});
	});

	/** Whether any finding has a page, so the list can be grouped by page. */
	const paginated = computed(() =>
		allLabelGroups.value.some((group) =>
			group.clusters.some((cluster) => pageOf(cluster.lead) != null),
		),
	);

	/** Whether the list is grouped by page (a paginated document's choice). */
	const groupingByPage = computed(
		() => groupBy.value === "page" && paginated.value,
	);

	/**
	 * The shown findings by page, in page order, each page's in reading order and
	 * clustered as under a label (one value, one detector), with the label part
	 * of the identity since a page mixes them. Findings with no page come last,
	 * under their own header.
	 */
	const pageGroups = computed<ListGroup[]>(() => {
		const pages = new Map<number | null, StudioEntityView[]>();
		for (const group of labelGroups.value)
			for (const cluster of group.clusters)
				for (const item of cluster.items) {
					const page = pageOf(item) ?? null;
					const onPage = pages.get(page);
					if (onPage) onPage.push(item);
					else pages.set(page, [item]);
				}
		const order = [...pages.keys()].sort((a, b) =>
			a === null ? 1 : b === null ? -1 : a - b,
		);
		return order.map((page) => {
			const items = (pages.get(page) ?? []).sort(readingOrder);
			// A finding with no value has nothing to repeat, so it stands alone.
			const clusters = clusterItems(items, (item) => ({
				group: `${page}:${item.label}:${item.placement}:${item.reveal}`,
				location: item.id,
			}));
			const name =
				page === null
					? t("studio.audit.noPage")
					: t("studio.audit.page", { page });
			return {
				key: `page:${page ?? "none"}`,
				label: "",
				name,
				count: items.length,
				clusters,
				section: {
					category: null,
					count: items.length,
					labels: [{ label: "", name, items, clusters }],
				},
			};
		});
	});

	/** The groups the list shows, as it's grouped. */
	const shownGroups = computed(() =>
		groupingByPage.value ? pageGroups.value : labelGroups.value,
	);

	/** The reviewer's additions the list shows, filtered like the rest. */
	const shownAdded = computed(() => {
		const added = options.added();
		return filtering.value ? added?.filter(matches) : added;
	});

	return {
		search,
		groupBy,
		pageScope,
		excludedLevels,
		excludedPlacements,
		excludedLabels,
		allLabelGroups,
		placementCounts,
		totalCount,
		onScreenCount,
		hasVisiblePages: computed(() => !!options.visiblePages()),
		menuFilterCount,
		paginated,
		groupingByPage,
		shownGroups,
		shownAdded,
		toggleLevel: (level: ConfidenceLevel) => toggleIn(excludedLevels, level),
		togglePlacement: (placement: Placement) =>
			toggleIn(excludedPlacements, placement),
		toggleLabelFilter: (label: string) => toggleIn(excludedLabels, label),
		clearMenuFilters,
		clearFilters,
	};
}

/** The audit list's state, as {@link useAuditList} gives it. */
export type AuditList = ReturnType<typeof useAuditList>;
