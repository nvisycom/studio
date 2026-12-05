<script setup lang="ts" generic="T extends string">
import { pillTabClass } from "./pillTab";
/**
 * Pill tabs for the app header, bound to a value rather than a route: the
 * views of one page (a list's filters, a page's two lists). Section tabs that
 * navigate between pages are `SectionTabs`, drawn the same.
 */
defineProps<{
	tabs: { value: T; label: string; count?: number }[];
	label: string;
}>();

const model = defineModel<T>({ required: true });
</script>

<template>
  <div role="tablist" :aria-label="label" class="flex min-w-0 gap-0.5 overflow-x-auto">
    <button
      v-for="tab in tabs"
      :key="tab.value"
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
  </div>
</template>
