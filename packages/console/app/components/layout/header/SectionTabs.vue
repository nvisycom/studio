<script setup lang="ts">
import { pillTabClass } from "./pillTab";

/**
 * A section's navigation tabs, for the app-header socket: a page in the section
 * renders `<HeaderSocket><SectionTabs :tabs="…" /></HeaderSocket>`. The tabs
 * are named after the page's category.
 *
 * The active tab is derived from the current path against each tab's `to`
 * (longest-match wins, so `/settings/data` beats the `/settings` root). An
 * optional `#actions` slot sits on the right for section-level controls. Both
 * sides shrink when the header narrows, and a row of tabs on either side
 * scrolls, so every tab stays reachable.
 */
export interface SectionTab {
	/** Stable value, the tab's key. */
	value: string;
	label: string;
	/** Workspace-relative path this tab links to, e.g. "/settings/data". */
	to: string;
}

const props = defineProps<{
	tabs: SectionTab[];
}>();

const { wLink } = useWorkspaceLink();
const route = useRoute();
const label = usePageCategory();

// The path within the workspace, to match each tab's `to` against.
const subPath = computed(() => route.path.replace(/^\/w\/[^/]+/, "") || "/");

// Active tab = the tab whose `to` is the longest prefix of the current path.
const activeValue = computed(() => {
	let best: SectionTab | undefined;
	for (const tab of props.tabs) {
		if (
			(subPath.value === tab.to || subPath.value.startsWith(`${tab.to}/`)) &&
			(!best || tab.to.length > best.to.length)
		) {
			best = tab;
		}
	}
	return best?.value ?? props.tabs[0]?.value;
});
</script>

<template>
  <div class="flex w-full min-w-0 items-center justify-between gap-2">
    <nav :aria-label="label" class="flex min-w-0 gap-0.5 overflow-x-auto">
      <NuxtLink
        v-for="tab in tabs"
        :key="tab.value"
        :to="wLink(tab.to)"
        :aria-current="tab.value === activeValue ? 'page' : undefined"
        :class="pillTabClass(tab.value === activeValue)"
      >
        {{ tab.label }}
      </NuxtLink>
    </nav>

    <div class="flex min-w-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </div>
</template>
