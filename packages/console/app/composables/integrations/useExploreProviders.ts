import type { ExploreProvider, TagKey } from "#console/utils/connections";
import {
	CATEGORIES,
	PROVIDERS,
	fileServiceForCard,
	llmProviderForCard,
	storageProviderForCard,
} from "#console/utils/connections";

/**
 * A connectable's three states, distinct because they mean different things to
 * the user:
 *  - `available`:    can be connected now (Connect button).
 *  - `unconfigured`: a provider Nvisy supports, but this deployment hasn't set
 *    it up (no OAuth app / family disabled in the connector catalog). Common on
 *    self-hosted deployments. NOT "coming soon" - it exists, it's just not
 *    wired up here.
 *  - `comingSoon`:   not built yet (bots), genuinely on the roadmap.
 */
type Availability = "available" | "unconfigured" | "comingSoon";

/** The localized, availability-resolved shape an `IntegrationRow` renders. */
export interface CardProvider {
	id: string;
	name: string;
	description: string;
	icon: string;
	kind: ExploreProvider["kind"];
	availability: Availability;
	isNew?: boolean;
	externalUrl?: string;
	packageName?: string;
	/** Where its connection lives, once connected. */
	connectedTo?: string;
}

type StatusFilter = "all" | "available" | "unavailable";

/** One section of the page: a category's integrations, under its name. */
interface ExploreSection {
	key: string;
	title: string;
	cards: CardProvider[];
}

// The connectable categories, in the order the page lists them.
const SECTION_ORDER = ["cloud-storage", "ai-enhancements", "productivity"];

/**
 * The explore page's view logic: the search and status filters over the
 * static provider {@link PROVIDERS} catalog, each provider's effective
 * availability (resolved against the deployment's connector catalog) and
 * whether it's connected, and the sections the page lists: one per category
 * of connectable services, then the SDKs and the automation tools, which live
 * outside the console. The page owns only the filter widgets and the connect
 * flow.
 */
export function useExploreProviders() {
	const { t } = useI18n();
	const { objectStoresAvailable, inferenceAvailable, fileServiceAvailable } =
		useConnectorCatalog();
	const { wLink } = useWorkspaceLink();
	const { connections } = useConnections();
	const { providers } = useProviders();

	// Filter state (page-local; bound to the header's search and Filter menu).
	const searchQuery = ref("");
	const statusFilter = ref<StatusFilter>("all");

	const query = computed(() => searchQuery.value.toLowerCase().trim());
	const hasActiveFilters = computed(
		() => !!searchQuery.value || statusFilter.value !== "all",
	);

	// What's connected, by the SDK's provider name: storage and file-service
	// connections, and model providers.
	const connectedServices = computed(
		() => new Set((connections.value ?? []).map((c) => c.provider)),
	);
	const connectedModels = computed(
		() => new Set((providers.value ?? []).map((p) => p.provider)),
	);
	function connectedTo(provider: ExploreProvider): string | undefined {
		const model = llmProviderForCard(provider.id);
		if (model)
			return connectedModels.value.has(model)
				? wLink("/integrations/providers")
				: undefined;
		const service =
			fileServiceForCard(provider.id) ?? storageProviderForCard(provider.id);
		return service && connectedServices.value.has(service)
			? wLink("/integrations")
			: undefined;
	}

	// Localization helpers.
	const providerName = (p: ExploreProvider) => t(p.nameKey);
	const providerDescription = (p: ExploreProvider) => t(p.descriptionKey);
	const tagName = (tag: TagKey) => t(`connections.explore.tags.${tag}`);

	// A connectable card's SDK-backed family availability, or null when it has no
	// SDK path yet (the bots). The catalog gates the former; the latter are
	// coming-soon.
	function catalogAvailable(provider: ExploreProvider): boolean | null {
		const fileProvider = fileServiceForCard(provider.id);
		if (fileProvider) return fileServiceAvailable(fileProvider);
		if (storageProviderForCard(provider.id)) return objectStoresAvailable.value;
		if (llmProviderForCard(provider.id)) return inferenceAvailable.value;
		return null;
	}

	function resolveAvailability(provider: ExploreProvider): Availability {
		if (provider.kind !== "connectable") {
			return provider.status === "available" ? "available" : "comingSoon";
		}
		const gated = catalogAvailable(provider);
		// SDK-backed: the catalog decides available vs. supported-but-unconfigured.
		if (gated !== null) return gated ? "available" : "unconfigured";
		// No SDK path yet (bots): genuinely coming soon.
		return "comingSoon";
	}

	// Each provider's availability, resolved once per catalog change rather than
	// on every filter and sort comparison.
	const availability = computed(
		() => new Map(PROVIDERS.map((p) => [p.id, resolveAvailability(p)])),
	);
	const isAvailable = (p: ExploreProvider) =>
		availability.value.get(p.id) === "available";

	function toCard(provider: ExploreProvider): CardProvider {
		return {
			id: provider.id,
			name: providerName(provider),
			description: providerDescription(provider),
			icon: provider.icon,
			kind: provider.kind,
			availability: availability.value.get(provider.id) ?? "comingSoon",
			isNew: provider.isNew,
			externalUrl: provider.externalUrl,
			packageName: provider.packageName,
			connectedTo: connectedTo(provider),
		};
	}

	// Free-text match over a provider's localized name, description, and tags.
	function matchesSearch(provider: ExploreProvider): boolean {
		if (!query.value) return true;
		const haystack = [
			providerName(provider),
			providerDescription(provider),
			...provider.tags.map(tagName),
		]
			.join(" ")
			.toLowerCase();
		return haystack.includes(query.value);
	}

	// "Available" is what can be used now: a service to connect, or an SDK.
	// "Unavailable" covers both unconfigured and coming soon.
	function matchesStatus(provider: ExploreProvider): boolean {
		const available = isAvailable(provider);
		if (statusFilter.value === "available") return available;
		if (statusFilter.value === "unavailable") return !available;
		return true;
	}

	// Order: available first (the actionable ones), then the rest, each by name.
	function byGroupThenName(a: ExploreProvider, b: ExploreProvider): number {
		const aAvail = isAvailable(a);
		const bAvail = isAvailable(b);
		if (aAvail !== bAvail) return aAvail ? -1 : 1;
		return providerName(a).localeCompare(providerName(b));
	}

	const sectionCards = (keep: (p: ExploreProvider) => boolean) =>
		PROVIDERS.filter((p) => keep(p) && matchesSearch(p) && matchesStatus(p))
			.sort(byGroupThenName)
			.map(toCard);

	// One section per category of connectable services, then the two that
	// live outside the console: the SDKs, and automation tools.
	const sections = computed<ExploreSection[]>(() => {
		const byCategory = SECTION_ORDER.map((key) => {
			const category = CATEGORIES.find((c) => c.key === key);
			return {
				key,
				title: category ? t(category.nameKey) : key,
				cards: sectionCards(
					(p) => p.kind === "connectable" && p.category === key,
				),
			};
		});
		return [
			...byCategory,
			{
				key: "sdk",
				title: t("connections.explore.sections.build.title"),
				cards: sectionCards(
					(p) => p.kind === "recommendation" && p.category === "sdk",
				),
			},
			{
				key: "automation",
				title: t("connections.explore.sections.automation.title"),
				cards: sectionCards(
					(p) => p.kind === "recommendation" && p.category !== "sdk",
				),
			},
		].filter((section) => section.cards.length > 0);
	});

	const noResults = computed(() => sections.value.length === 0);

	function clearAllFilters() {
		searchQuery.value = "";
		statusFilter.value = "all";
	}

	return {
		searchQuery,
		statusFilter,
		hasActiveFilters,
		sections,
		noResults,
		clearAllFilters,
	};
}
