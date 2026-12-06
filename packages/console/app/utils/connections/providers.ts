/**
 * The explore page's provider catalog: the static, localized list of services
 * it shows, plus the categories they group under.
 *
 * This is presentation data (i18n keys, brand icons), separate from the
 * SDK-level provider tags and the card-id -> SDK-provider mappers in the
 * sibling modules (storage / llm / fileservice). A connectable provider's
 * availability comes from the connector catalog at render time, not from here.
 */

/** Tag keys shown as chips on a card; each maps to `connections.explore.tags.<key>`. */
export type TagKey =
	| "fileSync"
	| "import"
	| "export"
	| "notifications"
	| "messaging"
	| "collaboration"
	| "notes"
	| "database"
	| "analytics"
	| "automation"
	| "noCode"
	| "ai"
	| "enterprise"
	| "developer"
	| "sdk";

interface ProviderBase {
	id: string;
	nameKey: string;
	descriptionKey: string;
	icon: string;
	category: string;
	tags: TagKey[];
}

/**
 * A service connected in-console, creating a connection (object stores, cloud
 * file services, bots, AI models). Whether it can be connected here is the
 * connector catalog's answer.
 */
export interface ConnectableProvider extends ProviderBase {
	kind: "connectable";
}

/**
 * An external route we point at (SDKs, automation tools), never connected
 * in-console: it links out, or is still to come.
 */
export interface RecommendedProvider extends ProviderBase {
	kind: "recommendation";
	status: "available" | "comingSoon";
	externalUrl?: string;
	/** The package to install, for an SDK; its link names it. */
	packageName?: string;
}

/** A provider surfaced on the explore page. */
export type ExploreProvider = ConnectableProvider | RecommendedProvider;

/** A category of connectable services, as the page heads its section. */
export interface ExploreCategory {
	key: string;
	nameKey: string;
}

/** The connectable categories, in the order the page lists them. */
export const CATEGORIES: ExploreCategory[] = [
	{
		key: "cloud-storage",
		nameKey: "connections.explore.categories.cloudStorage.name",
	},
	{
		key: "ai-enhancements",
		nameKey: "connections.explore.categories.ai.name",
	},
	{
		key: "productivity",
		nameKey: "connections.explore.categories.productivity.name",
	},
];

// i18n key prefix for a provider's copy, e.g. `<ITEMS>.googleDrive.name`.
const ITEMS = "connections.explore.items";

export const PROVIDERS: ExploreProvider[] = [
	// Cloud storage & object stores
	{
		id: "google-drive",
		nameKey: `${ITEMS}.googleDrive.name`,
		descriptionKey: `${ITEMS}.googleDrive.description`,
		icon: "/integration/google-drive.svg",
		kind: "connectable",
		category: "cloud-storage",
		tags: ["fileSync", "import", "export"],
	},
	{
		id: "onedrive",
		nameKey: `${ITEMS}.oneDrive.name`,
		descriptionKey: `${ITEMS}.oneDrive.description`,
		icon: "/integration/microsoft-onedrive.svg",
		kind: "connectable",
		category: "cloud-storage",
		tags: ["fileSync", "import", "export", "enterprise"],
	},
	{
		id: "dropbox",
		nameKey: `${ITEMS}.dropbox.name`,
		descriptionKey: `${ITEMS}.dropbox.description`,
		icon: "/integration/dropbox.svg",
		kind: "connectable",
		category: "cloud-storage",
		tags: ["fileSync", "import", "export"],
	},
	{
		id: "box",
		nameKey: `${ITEMS}.box.name`,
		descriptionKey: `${ITEMS}.box.description`,
		icon: "/integration/box.svg",
		kind: "connectable",
		category: "cloud-storage",
		tags: ["fileSync", "import", "export", "enterprise"],
	},
	{
		id: "aws-s3",
		nameKey: `${ITEMS}.awsS3.name`,
		descriptionKey: `${ITEMS}.awsS3.description`,
		icon: "/integration/aws-s3.svg",
		kind: "connectable",
		category: "cloud-storage",
		tags: ["fileSync", "developer", "enterprise"],
	},
	{
		id: "azure",
		nameKey: `${ITEMS}.azure.name`,
		descriptionKey: `${ITEMS}.azure.description`,
		icon: "/integration/azure.svg",
		kind: "connectable",
		category: "cloud-storage",
		tags: ["fileSync", "enterprise"],
	},
	{
		id: "gcs",
		nameKey: `${ITEMS}.gcs.name`,
		descriptionKey: `${ITEMS}.gcs.description`,
		icon: "/integration/gcs.svg",
		kind: "connectable",
		category: "cloud-storage",
		tags: ["fileSync", "enterprise"],
	},
	// Bots & messaging
	{
		id: "slack",
		nameKey: `${ITEMS}.slack.name`,
		descriptionKey: `${ITEMS}.slack.description`,
		icon: "/integration/slack.svg",
		kind: "connectable",
		category: "productivity",
		tags: ["notifications", "messaging", "collaboration"],
	},
	{
		id: "teams",
		nameKey: `${ITEMS}.teams.name`,
		descriptionKey: `${ITEMS}.teams.description`,
		icon: "/integration/microsoft-teams.svg",
		kind: "connectable",
		category: "productivity",
		tags: ["notifications", "messaging", "collaboration", "enterprise"],
	},
	// AI models
	{
		id: "chatgpt",
		nameKey: `${ITEMS}.chatgpt.name`,
		descriptionKey: `${ITEMS}.chatgpt.description`,
		icon: "/integration/openai.svg",
		kind: "connectable",
		category: "ai-enhancements",
		tags: ["ai", "automation"],
	},
	{
		id: "claude",
		nameKey: `${ITEMS}.claude.name`,
		descriptionKey: `${ITEMS}.claude.description`,
		icon: "/integration/anthropic.svg",
		kind: "connectable",
		category: "ai-enhancements",
		tags: ["ai", "automation"],
	},
	{
		id: "ollama",
		nameKey: `${ITEMS}.ollama.name`,
		descriptionKey: `${ITEMS}.ollama.description`,
		icon: "/integration/ollama.svg",
		kind: "connectable",
		category: "ai-enhancements",
		tags: ["ai", "developer"],
	},
	// Recommendations: automation tools
	{
		id: "zapier",
		nameKey: `${ITEMS}.zapier.name`,
		descriptionKey: `${ITEMS}.zapier.description`,
		icon: "/integration/zapier.svg",
		status: "comingSoon",
		kind: "recommendation",
		category: "data-analytics",
		tags: ["automation", "noCode", "developer"],
		externalUrl: "https://zapier.com",
	},
	{
		id: "make",
		nameKey: `${ITEMS}.make.name`,
		descriptionKey: `${ITEMS}.make.description`,
		icon: "/integration/make.svg",
		status: "comingSoon",
		kind: "recommendation",
		category: "data-analytics",
		tags: ["automation", "noCode"],
		externalUrl: "https://www.make.com",
	},
	{
		id: "n8n",
		nameKey: `${ITEMS}.n8n.name`,
		descriptionKey: `${ITEMS}.n8n.description`,
		icon: "/integration/n8n.svg",
		status: "comingSoon",
		kind: "recommendation",
		category: "data-analytics",
		tags: ["automation", "noCode", "developer"],
		externalUrl: "https://n8n.io",
	},
	// Recommendations: SDKs
	{
		id: "javascript-sdk",
		nameKey: `${ITEMS}.javascriptSdk.name`,
		descriptionKey: `${ITEMS}.javascriptSdk.description`,
		icon: "/integration/javascript.svg",
		status: "available",
		kind: "recommendation",
		category: "sdk",
		tags: ["sdk", "developer"],
		externalUrl: "https://www.npmjs.com/package/@nvisy/sdk",
		packageName: "@nvisy/sdk",
	},
	{
		id: "python-sdk",
		nameKey: `${ITEMS}.pythonSdk.name`,
		descriptionKey: `${ITEMS}.pythonSdk.description`,
		icon: "/integration/python.svg",
		status: "available",
		kind: "recommendation",
		category: "sdk",
		tags: ["sdk", "developer"],
		externalUrl: "https://pypi.org/project/nvisy-sdk/",
		packageName: "nvisy-sdk",
	},
	{
		id: "rust-sdk",
		nameKey: `${ITEMS}.rustSdk.name`,
		descriptionKey: `${ITEMS}.rustSdk.description`,
		icon: "/integration/rust.svg",
		status: "available",
		kind: "recommendation",
		category: "sdk",
		tags: ["sdk", "developer"],
		externalUrl: "https://crates.io/crates/nvisy-sdk",
		packageName: "nvisy-sdk",
	},
];
