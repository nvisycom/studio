import type { LucideIcon } from "@lucide/vue";
import {
	BarChart3,
	Bell,
	ClipboardCheck,
	CreditCard,
	Database,
	FileSearch,
	FolderOpen,
	KeyRound,
	LayoutDashboard,
	PenTool,
	Puzzle,
	ScanSearch,
	ShieldCheck,
	Settings,
	User,
	Users,
	Webhook as WebhookIcon,
} from "@lucide/vue";

/**
 * A single navigable destination in the app shell.
 *
 * `shortcut` is the letter of the `⌘`/`Ctrl` + key global shortcut (rendered in
 * the command menu and bound by it — one source, so the hint and the binding
 * can't drift). `disabled` reflects gating (no workspace, insufficient role);
 * disabled items still render in the sidebar (greyed) but are dropped from the
 * command menu.
 */
export interface NavigationItem {
	/** Stable id, also used as the command-menu entry key. */
	id: string;
	title: string;
	url: string;
	icon: LucideIcon;
	shortcut?: string;
	disabled?: boolean;
}

export interface NavigationGroup {
	id: string;
	label: string;
	items: NavigationItem[];
}

/**
 * Items whose data lives only on the server. A local workspace has nothing to
 * show for them, so they're dropped from its navigation rather than greyed.
 * Reviews and members need workspace accounts; the detections list is a server
 * view (a local workspace's detections are seen per document in the studio).
 */
const SERVER_ONLY_ITEMS = new Set([
	"members",
	"reviews",
	"detections",
	"integrations",
	"webhooks",
	"analytics",
	"logs",
	"billing",
]);

/**
 * The app's navigation, declared once for the sidebar and the command menu:
 * the workspace home, its groups, the entry to settings, and the settings pages'
 * own groups. Gating (workspace presence, role, a local workspace's server-only
 * items) is applied here.
 */

export function useNavigation() {
	const { t } = useI18n();
	const { wLink } = useWorkspaceLink();
	const { currentWorkspaceSlug, currentWorkspace, currentWorkspaceIsLocal } =
		useWorkspaces();
	const { isAuthenticated } = useAuth();

	// Gating follows the active workspace, not the session: a local workspace
	// drops the server-only items and has no role to gate on; a server workspace
	// shows them, on desktop too.
	const localWorkspace = currentWorkspaceIsLocal;

	const hasWorkspace = computed(() => !!currentWorkspaceSlug.value);
	const isAdminOrOwner = computed(() => {
		if (localWorkspace.value) return true;
		const role = currentWorkspace.value?.memberRole;
		return role === "owner" || role === "admin";
	});

	/** Drops a local workspace's server-only items, then any group left empty. */
	function gate(groups: NavigationGroup[]): NavigationGroup[] {
		return groups
			.map((group) => ({
				...group,
				items: localWorkspace.value
					? group.items.filter((item) => !SERVER_ONLY_ITEMS.has(item.id))
					: group.items,
			}))
			.filter((group) => group.items.length > 0);
	}

	// Overview stands alone above the labeled groups (it's the workspace home).
	const overview = computed<NavigationItem>(() => ({
		id: "overview",
		title: t("sidebar.overview"),
		url: wLink("/"),
		icon: LayoutDashboard,
		shortcut: "O",
		disabled: !hasWorkspace.value,
	}));

	// The workspace's settings pages, and billing beside them, shown but not
	// yet available.
	const workspaceSettings = computed<NavigationItem[]>(() => {
		const disabled = !hasWorkspace.value;
		return [
			{
				id: "settings",
				title: t("settings.pages.general"),
				url: wLink("/settings/general"),
				icon: Settings,
				disabled,
			},
			{
				id: "settings-data",
				title: t("settings.pages.data"),
				url: wLink("/settings/data"),
				icon: Database,
				disabled,
			},
			{
				id: "settings-notifications",
				title: t("settings.pages.notifications"),
				url: wLink("/settings/notifications"),
				icon: Bell,
				disabled,
			},
			{
				id: "members",
				title: t("settings.pages.members"),
				url: wLink("/settings/members"),
				icon: Users,
				shortcut: "T",
				disabled,
			},
			{
				id: "billing",
				title: t("sidebar.billing"),
				url: wLink("/billing"),
				icon: CreditCard,
				disabled: true,
			},
		];
	});

	/** Where settings open from the app: the workspace's general settings. */
	const settingsEntry = computed<NavigationItem>(() => ({
		id: "settings",
		title: t("sidebar.settings"),
		url: wLink("/settings/general"),
		icon: Settings,
		disabled: !hasWorkspace.value,
	}));

	const groups = computed<NavigationGroup[]>(() => {
		const workspaceDisabled = !hasWorkspace.value;
		// Automation is admin/owner-only.
		const automationDisabled = !hasWorkspace.value || !isAdminOrOwner.value;

		return gate([
			{
				id: "workspace",
				label: t("sidebar.workspace"),
				items: [
					{
						id: "documents",
						title: t("sidebar.documents"),
						url: wLink("/documents"),
						icon: FolderOpen,
						shortcut: "F",
						disabled: workspaceDisabled,
					},
					{
						id: "studio",
						title: t("sidebar.studio"),
						url: wLink("/studio"),
						icon: PenTool,
						shortcut: "S",
						disabled: workspaceDisabled,
					},
					{
						id: "detections",
						title: t("sidebar.detections"),
						url: wLink("/detections"),
						icon: ScanSearch,
						disabled: automationDisabled,
					},
					{
						id: "reviews",
						title: t("sidebar.reviews"),
						url: wLink("/reviews"),
						icon: ClipboardCheck,
						shortcut: "R",
						disabled: workspaceDisabled,
					},
					{
						id: "policies",
						title: t("sidebar.policies"),
						url: wLink("/policies"),
						icon: ShieldCheck,
						disabled: automationDisabled,
					},
				],
			},
			{
				id: "automation",
				label: t("sidebar.automation"),
				items: [
					{
						id: "integrations",
						title: t("sidebar.connections"),
						url: wLink("/integrations"),
						icon: Puzzle,
						shortcut: "I",
						disabled: automationDisabled,
					},
					{
						id: "webhooks",
						title: t("sidebar.webhooks"),
						url: wLink("/webhooks"),
						icon: WebhookIcon,
						disabled: workspaceDisabled,
					},
				],
			},
			{
				id: "observability",
				label: t("sidebar.observability"),
				items: [
					{
						id: "analytics",
						title: t("sidebar.analytics"),
						url: wLink("/analytics"),
						icon: BarChart3,
						shortcut: "A",
						disabled: workspaceDisabled,
					},
					{
						id: "logs",
						title: t("sidebar.logs"),
						url: wLink("/analytics/logs"),
						icon: FileSearch,
						shortcut: "L",
						disabled: workspaceDisabled,
					},
				],
			},
			{
				id: "settings",
				label: t("commandMenu.settings"),
				items: workspaceSettings.value,
			},
		]);
	});

	// The settings pages' own navigation: the account's pages, then the
	// workspace's.
	const settingsGroups = computed<NavigationGroup[]>(() =>
		gate([
			...(isAuthenticated.value
				? [
						{
							id: "account",
							label: t("sidebar.account"),
							items: [
								{
									id: "profile",
									title: t("sidebar.profile"),
									url: "/account/general",
									icon: User,
								},
								{
									id: "tokens",
									title: t("sidebar.apiTokens"),
									url: "/account/tokens",
									icon: KeyRound,
								},
							],
						},
					]
				: []),
			...(hasWorkspace.value
				? [
						{
							id: "workspace",
							label: t("sidebar.workspace"),
							items: workspaceSettings.value,
						},
					]
				: []),
		]),
	);

	return {
		overview,
		groups,
		settingsEntry,
		settingsGroups,
		hasWorkspace,
		isAdminOrOwner,
	};
}
