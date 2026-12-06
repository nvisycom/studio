<script setup lang="ts" generic="T extends string">
import type { Component } from "vue";
import { Check, ChevronDown, ChevronRight } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	Combobox,
	ComboboxAnchor,
	ComboboxEmpty,
	ComboboxGroup,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
	ComboboxTrigger,
} from "#console/components/ui/combobox";
import { FILTER_ROW_CLASS, useInFilterMenu } from "./menu";

/**
 * One property of a table's filters that takes several values, searchable.
 * Inside the Filter menu it is a row naming the chosen values, opening the
 * list beside it; in a toolbar row it is a button with the chosen count.
 */
const props = defineProps<{
	label: string;
	options: { value: T; label: string }[];
	icon: Component;
	searchPlaceholder: string;
	emptyText: string;
	/** Classes for each option, e.g. a mono face for file formats. */
	itemClass?: string;
}>();

const { t } = useI18n();
const model = defineModel<T[]>({ default: () => [] });
const inMenu = useInFilterMenu();

// What's chosen, or "Any" with nothing chosen, as the other filter rows say.
const chosen = computed(
	() =>
		listSummary(
			props.options
				.filter((option) => model.value.includes(option.value))
				.map((option) => option.label),
		) || t("table.filters.any"),
);
</script>

<template>
  <Combobox v-model="model" multiple>
    <ComboboxAnchor as-child>
      <ComboboxTrigger as-child>
        <button v-if="inMenu" type="button" :class="FILTER_ROW_CLASS">
          <component :is="icon" :size="14" class="shrink-0 text-muted-foreground" />
          <span class="min-w-0 flex-1 truncate">{{ label }}</span>
          <span class="max-w-28 truncate text-muted-foreground">{{ chosen }}</span>
          <ChevronRight :size="13" class="shrink-0 text-muted-foreground" />
        </button>
        <Button v-else variant="outline" size="sm" class="shrink-0 gap-1.5 font-normal">
          <component :is="icon" :size="14" class="text-muted-foreground" />
          {{ label }}
          <span v-if="model.length" class="tabular-nums text-muted-foreground">{{ model.length }}</span>
          <ChevronDown :size="13" class="text-muted-foreground" />
        </Button>
      </ComboboxTrigger>
    </ComboboxAnchor>

    <ComboboxList
      align="start"
      :side="inMenu ? 'right' : 'bottom'"
      :side-offset="inMenu ? 8 : 4"
      class="w-52"
    >
      <ComboboxInput :placeholder="searchPlaceholder" />
      <ComboboxEmpty>{{ emptyText }}</ComboboxEmpty>
      <ComboboxGroup>
        <ComboboxItem
          v-for="option in options"
          :key="option.value"
          :value="option.value"
          :class="itemClass"
        >
          <Check
            :size="14"
            class="mr-2 shrink-0"
            :class="model.includes(option.value) ? 'opacity-100' : 'opacity-0'"
          />
          {{ option.label }}
        </ComboboxItem>
      </ComboboxGroup>
    </ComboboxList>
  </Combobox>
</template>
