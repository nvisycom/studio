import type { SectionTab } from "#console/components/layout/header";

/**
 * The navigation tabs for each header section, translated. A page renders its
 * section's tabs into the app-header socket via
 * `<HeaderSocket><SectionTabs :tabs="tabs.policies" /></HeaderSocket>`, the
 * one place each section's tabs are defined.
 */
export function useSectionTabs() {
	const { t } = useI18n();

	const policies = computed<SectionTab[]>(() => [
		{
			value: "policies",
			label: t("header.tabs.policies.index"),
			to: "/policies",
		},
		{
			value: "templates",
			label: t("header.tabs.policies.templates"),
			to: "/policies/templates",
		},
	]);

	const integrations = computed<SectionTab[]>(() => [
		{
			value: "connections",
			label: t("header.tabs.connections.connections"),
			to: "/integrations",
		},
		{
			value: "providers",
			label: t("header.tabs.connections.providers"),
			to: "/integrations/providers",
		},
		{
			value: "explore",
			label: t("header.tabs.connections.explore"),
			to: "/integrations/explore",
		},
	]);

	const observability = computed<SectionTab[]>(() => [
		{
			value: "analytics",
			label: t("header.tabs.observability.analytics"),
			to: "/analytics",
		},
		{
			value: "logs",
			label: t("header.tabs.observability.logs"),
			to: "/analytics/logs",
		},
	]);

	const settings = computed<SectionTab[]>(() => [
		{
			value: "general",
			label: t("header.tabs.settings.general"),
			to: "/settings/general",
		},
		{
			value: "data",
			label: t("header.tabs.settings.data"),
			to: "/settings/data",
		},
		{
			value: "notifications",
			label: t("header.tabs.settings.notifications"),
			to: "/settings/notifications",
		},
	]);

	// Account tabs live outside a workspace.
	const account = computed<SectionTab[]>(() => [
		{
			value: "general",
			label: t("sidebar.profile"),
			to: "/account/general",
			absolute: true,
		},
		{
			value: "tokens",
			label: t("sidebar.apiTokens"),
			to: "/account/tokens",
			absolute: true,
		},
	]);

	return { policies, integrations, settings, observability, account };
}
