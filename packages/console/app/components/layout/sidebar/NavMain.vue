<script setup lang="ts">
import type { LucideIcon } from "@lucide/vue";
import { ChevronDown } from "@lucide/vue";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "#console/components/ui/collapsible";
import {
	SidebarGroup,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	useSidebar,
} from "#console/components/ui/sidebar";

interface NavItem {
	title: string;
	url: string;
	icon?: LucideIcon;
	disabled?: boolean;
	/** A count shown at the row's end, e.g. reviews waiting on you. */
	count?: number;
}

/**
 * One labelled group of the sidebar. Its label folds the group away, and the
 * item for the current page is highlighted. Collapsed to icons, the label
 * gives way to a hairline, and every group shows its items. Without a label the items stand on
 * their own, as the top of the sidebar does. A disabled group dims its label;
 * its items dim as disabled ones.
 */
const props = withDefaults(
	defineProps<{
		items: NavItem[];
		label?: string;
		/** The url of the item for the current page, if it is in this group. */
		activeUrl?: string | null;
		disabled?: boolean;
	}>(),
	{
		label: undefined,
		activeUrl: null,
		disabled: false,
	},
);

const open = ref(true);
const { state, isMobile } = useSidebar();
const iconsOnly = computed(
	() => state.value === "collapsed" && !isMobile.value,
);
</script>

<template>
  <Collapsible
    :open="open || iconsOnly"
    :disabled="iconsOnly"
    as-child
    @update:open="open = $event"
  >
    <SidebarGroup class="py-0">
      <!-- Collapsed to icons, a hairline stands in for the hidden label. -->
      <div
        v-if="label"
        aria-hidden="true"
        class="mx-auto my-2 hidden h-px w-5 bg-sidebar-border group-data-[collapsible=icon]:block"
      />
      <CollapsibleTrigger v-if="label" as-child>
        <SidebarGroupLabel
          as="button"
          class="mt-3 h-6 w-fit gap-1 text-xs tracking-normal text-sidebar-foreground/55 hover:text-sidebar-foreground/80 group-data-[collapsible=icon]:hidden"
          :class="{ 'opacity-50': disabled }"
        >
          {{ label }}
          <ChevronDown
            class="size-3! transition-transform duration-150"
            :class="{ '-rotate-90': !open }"
          />
        </SidebarGroupLabel>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenu class="gap-px">
          <SidebarMenuItem v-for="item in items" :key="item.url">
            <SidebarMenuButton
              size="sm"
              class="text-[13px] font-normal [&>svg]:text-sidebar-foreground/55 data-[active=true]:font-medium data-[active=true]:[&>svg]:text-sidebar-foreground"
              :is-active="!item.disabled && item.url === props.activeUrl"
              :tooltip="item.disabled ? undefined : item.title"
              as-child
            >
              <NuxtLink v-if="!item.disabled && !disabled" :to="item.url">
                <component :is="item.icon" v-if="item.icon" />
                <span>{{ item.title }}</span>
                <span
                  v-if="item.count"
                  class="ml-auto text-xs font-normal tabular-nums text-sidebar-foreground/55 group-data-[collapsible=icon]:hidden"
                >
                  {{ item.count }}
                </span>
              </NuxtLink>
              <span v-else class="cursor-not-allowed opacity-50">
                <component :is="item.icon" v-if="item.icon" />
                <span>{{ item.title }}</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </CollapsibleContent>
    </SidebarGroup>
  </Collapsible>
</template>
