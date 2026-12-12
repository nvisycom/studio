<script setup lang="ts">
import {
	Bell,
	ChevronLeft,
	ClipboardList,
	Inbox,
	CreditCard,
	Database,
	FilePlus2,
	KeyRound,
	MessagesSquare,
	Search,
	Settings,
	User,
	Users,
} from "@lucide/vue";
import NavMain from "#console/components/layout/sidebar/NavMain.vue";
import NavUser from "#console/components/layout/sidebar/NavUser.vue";
import WorkspaceSwitcher from "#console/components/layout/sidebar/WorkspaceSwitcher.vue";
import HelpChat from "#console/components/layout/HelpChat.vue";
import ServiceStatus from "#console/components/layout/sidebar/ServiceStatus.vue";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarHeader,
} from "#console/components/ui/sidebar";

/*
 * The shell's sidebar: the workspace, then search and upload beside it; the
 * workspace's home; its labelled groups; and settings, support and the account
 * at the foot. No dividers: spacing and the groups' labels separate it.
 *
 * It takes no props of its own; any attrs a caller sets fall through to
 * <Sidebar>. (Declaring props here would force a type-import that
 * @vue/compiler-sfc can't resolve via `#console` from inside the layer.)
 */
const { t } = useI18n();
const route = useRoute();
const { open: openHelpChat } = useHelpChat();
const { open: openCommandMenu } = useCommandMenu();
const { openUpload } = useDocumentsView();
const { wLink } = useWorkspaceLink();
const { currentWorkspaceIsLocal } = useWorkspaces();
const { isAuthenticated } = useAuth();

// Navigation is defined once in useNavigation and shared with the command menu,
// so a route added there appears in both.
const { overview, groups: allGroups, hasWorkspace } = useNavigation();
// The settings group sits at the foot, below, not among the groups.
const groups = computed(() =>
	allGroups.value.filter((group) => group.id !== "settings"),
);

// The foot of the sidebar: settings (billing lives inside them).
const footer = computed(() => [
	{
		title: t("sidebar.settings"),
		url: wLink("/settings/general"),
		icon: Settings,
		disabled: !hasWorkspace.value,
	},
]);

// Whether the page sits under a workspace path. Without a workspace `wLink`
// gives "/", which every path starts with.
function underWorkspace(path: string): boolean {
	return hasWorkspace.value && route.path.startsWith(wLink(path));
}

// The item for the current page: the longest url the path sits under, so
// /analytics/logs highlights Activity log rather than Analytics. The workspace
// home matches only exactly, or it would match every page.
const activeUrl = computed(() => {
	const path = route.path.replace(/\/+$/, "");
	const urls = [
		...groups.value.flatMap((g) => g.items.map((i) => i.url)),
		...footer.value.map((i) => i.url),
	];
	let best: string | null =
		path === overview.value.url ? overview.value.url : null;
	for (const url of urls) {
		if (
			(path === url || path.startsWith(`${url}/`)) &&
			url.length > (best?.length ?? 0)
		)
			best = url;
	}
	// The settings pages share one entry, at its first page.
	if (!best && underWorkspace("/settings")) best = wLink("/settings/general");
	return best;
});

// Settings and account pages swap the app's navigation for their own: back to
// the app, then the account's pages and the workspace's.
const inSettings = computed(
	() =>
		route.path.startsWith("/account") ||
		underWorkspace("/settings") ||
		underWorkspace("/billing"),
);
const settingsGroups = computed(() => [
	...(isAuthenticated.value
		? [
				{
					id: "account",
					label: t("sidebar.account"),
					items: [
						{
							title: t("sidebar.profile"),
							url: "/account/general",
							icon: User,
						},
						{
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
					items: [
						{
							title: t("header.tabs.settings.general"),
							url: wLink("/settings/general"),
							icon: Settings,
						},
						{
							title: t("header.tabs.settings.data"),
							url: wLink("/settings/data"),
							icon: Database,
						},
						{
							title: t("header.tabs.settings.notifications"),
							url: wLink("/settings/notifications"),
							icon: Bell,
						},
						// Members is the Team page, which keeps the app's navigation.
						...(currentWorkspaceIsLocal.value
							? []
							: [
									{
										title: t("sidebar.members"),
										url: wLink("/settings/members"),
										icon: Users,
									},
									{
										title: t("sidebar.billing"),
										url: wLink("/billing"),
										icon: CreditCard,
									},
								]),
					],
				},
			]
		: []),
]);
const settingsActiveUrl = computed(() => {
	const path = route.path.replace(/\/+$/, "");
	return (
		settingsGroups.value
			.flatMap((g) => g.items)
			.find((i) => path === i.url || path.startsWith(`${i.url}/`))?.url ?? null
	);
});

// "My reviews": the reviews list filtered to the reviews assigned to you, with
// how many wait on your approval, counted by the server. Reviews are
// server-only.
const { accountId } = useAccount();
const showMyReviews = computed(
	() =>
		hasWorkspace.value &&
		!currentWorkspaceIsLocal.value &&
		isAuthenticated.value,
);
const { total: awaitingMe } = useReviews(
	computed(() =>
		showMyReviews.value && accountId.value
			? { awaitingApprovalBy: accountId.value, limit: 1, includeCount: true }
			: null,
	),
);
const myReviewsUrl = computed(() => `${wLink("/reviews")}?assignee=me`);

// The inbox: this workspace's notifications and how many are unread.
// Server-only.
const { unreadCount } = useWorkspaceNotifications();
const topItems = computed(() => [
	...(showMyReviews.value
		? [
				{
					title: t("inbox.title"),
					url: wLink("/inbox"),
					icon: Inbox,
					count: unreadCount.value || undefined,
				},
			]
		: []),
	overview.value,
	...(showMyReviews.value
		? [
				{
					title: t("sidebar.myReviews"),
					url: myReviewsUrl.value,
					icon: ClipboardList,
					count: awaitingMe.value || undefined,
				},
			]
		: []),
]);
const topActiveUrl = computed(() => {
	if (route.path === wLink("/inbox")) return wLink("/inbox");
	if (
		route.path === wLink("/reviews") &&
		(route.query.assignee === "me" || route.query.assignee === accountId.value)
	)
		return myReviewsUrl.value;
	return activeUrl.value;
});

/** Upload lives on the documents page, so go there with its dialog open. */
function upload() {
	openUpload();
	navigateTo(wLink("/documents"));
}

// A group is greyed when every item in it is gated off.
const allDisabled = (items: { disabled?: boolean }[]) =>
	items.length > 0 && items.every((i) => i.disabled);
</script>

<template>
  <Sidebar collapsible="icon" variant="inset">
    <SidebarHeader class="flex-row items-center gap-1 px-2 pt-2 pb-1">
      <div class="min-w-0 flex-1">
        <WorkspaceSwitcher />
      </div>
      <button
        type="button"
        class="flex size-7 shrink-0 items-center justify-center rounded-md text-sidebar-foreground/60 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground group-data-[collapsible=icon]:hidden"
        :aria-label="t('sidebar.search')"
        :title="t('sidebar.search')"
        @click="openCommandMenu"
      >
        <Search :size="15" />
      </button>
      <button
        v-if="hasWorkspace"
        type="button"
        class="flex size-7 shrink-0 items-center justify-center rounded-md border border-sidebar-border bg-background text-sidebar-foreground shadow-xs hover:bg-sidebar-accent/60 group-data-[collapsible=icon]:hidden"
        :aria-label="t('sidebar.upload')"
        :title="t('sidebar.upload')"
        @click="upload"
      >
        <FilePlus2 :size="14" />
      </button>
    </SidebarHeader>

    <SidebarContent v-if="inSettings" class="gap-0 pb-2">
      <div class="px-2 pt-1 pb-2">
        <NuxtLink
          :to="hasWorkspace ? overview.url : '/'"
          class="flex h-7 items-center gap-2 rounded-md px-2 text-[13px] font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
        >
          <ChevronLeft class="size-4 shrink-0" />
          <span class="truncate group-data-[collapsible=icon]:sr-only">
            {{ t("sidebar.backToApp") }}
          </span>
        </NuxtLink>
      </div>
      <NavMain
        v-for="group in settingsGroups"
        :key="group.id"
        :items="group.items"
        :label="group.label"
        :active-url="settingsActiveUrl"
      />
    </SidebarContent>

    <SidebarContent v-else class="gap-0 pb-2">
      <NavMain :items="topItems" :active-url="topActiveUrl" />
      <!-- A group renders only when it has items: a local workspace filters out
           the server-only ones, which can empty a whole group. -->
      <template v-for="group in groups" :key="group.id">
        <NavMain
          v-if="group.items.length > 0"
          :items="group.items"
          :label="group.label"
          :active-url="topActiveUrl"
          :disabled="allDisabled(group.items)"
        />
      </template>
    </SidebarContent>

    <SidebarFooter class="gap-0 px-0 pt-0 pb-2">
      <NavMain v-if="!inSettings" :items="footer" :active-url="activeUrl" />
      <div class="px-2">
        <ServiceStatus />
        <button
          v-if="!currentWorkspaceIsLocal"
          type="button"
          class="flex h-7 w-full items-center gap-2 rounded-md px-2 text-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:p-2"
          @click="openHelpChat"
        >
          <MessagesSquare class="size-4 shrink-0 text-sidebar-foreground/55" />
          <span class="truncate group-data-[collapsible=icon]:sr-only">
            {{ t("sidebar.support") }}
          </span>
        </button>
      </div>
      <div class="mt-1 flex items-center px-2">
        <NavUser />
      </div>
    </SidebarFooter>
  </Sidebar>

  <HelpChat />
</template>
