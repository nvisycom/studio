<script setup lang="ts" generic="T extends string">
import { RovingFocusGroup, RovingFocusItem } from "reka-ui";
import { pillTabClass } from "./pillTab";
/**
 * Pill tabs for the app header, bound to a value rather than a route: the
 * views of one page (a list's filters, a page's two lists). Section tabs that
 * navigate between pages are `SectionTabs`, drawn the same. One tab stop: the
 * arrow keys move between tabs, Enter or Space opens one.
 */
defineProps<{
	tabs: { value: T; label: string; count?: number }[];
	label: string;
}>();

const model = defineModel<T>({ required: true });
</script>

<template>
  <RovingFocusGroup
    role="tablist"
    :aria-label="label"
    orientation="horizontal"
    loop
    class="flex min-w-0 gap-0.5 overflow-x-auto"
  >
    <RovingFocusItem
      v-for="tab in tabs"
      :key="tab.value"
      as-child
      :active="model === tab.value"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="model === tab.value"
        :class="pillTabClass(model === tab.value)"
        @click="model = tab.value"
      >
        {{ tab.label }}
        <span v-if="tab.count !== undefined" class="tabular-nums text-muted-foreground">
          {{ tab.count }}
        </span>
      </button>
    </RovingFocusItem>
  </RovingFocusGroup>
</template>
