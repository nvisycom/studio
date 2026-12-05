<script setup lang="ts">
import { computed, ref } from "vue";
import { Check, ChevronDown, ChevronRight, ListFilter, X } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#console/components/ui/popover";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "#console/components/ui/command";
import EntityAvatar from "#console/components/avatar/EntityAvatar.vue";
import type { TableFilterOption } from "./filters";
import { FILTER_ROW_CLASS, useInFilterMenu } from "./menu";

const value = defineModel<string>({ default: "all" });
const props = withDefaults(
	defineProps<{
		label: string;
		allLabel: string;
		options: TableFilterOption[];
		defaultValue?: string;
		searchPlaceholder?: string;
		emptyLabel?: string;
		loading?: boolean;
	}>(),
	{ defaultValue: "all" },
);
const { t } = useI18n();
const open = ref(false);
// Inside the Filter menu, a row that opens its options to the side.
const inMenu = useInFilterMenu();
const active = computed(() => value.value !== props.defaultValue);
const selected = computed(() =>
	props.options.find((option) => option.value === value.value),
);
function choose(next: string) {
	value.value = next === value.value ? props.defaultValue : next;
	open.value = false;
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger v-if="inMenu" as-child>
      <button type="button" :class="FILTER_ROW_CLASS">
        <ListFilter :size="14" class="shrink-0 text-muted-foreground" />
        <span class="min-w-0 flex-1 truncate">{{ label }}</span>
        <span class="max-w-28 truncate text-muted-foreground">{{ active ? selected?.label : allLabel }}</span>
        <ChevronRight :size="13" class="shrink-0 text-muted-foreground" />
      </button>
    </PopoverTrigger>
    <div v-else class="relative w-64 max-w-full shrink-0">
      <PopoverTrigger as-child>
        <Button variant="outline" size="sm" class="w-full justify-start gap-2 pr-14" :aria-label="label" :class="active && 'border-foreground/30 bg-muted/30'">
          <EntityAvatar v-if="selected?.avatarName" size="sm" class="shrink-0" :name="selected.avatarName" :src="selected.avatarUrl" />
          <component :is="selected?.icon ?? ListFilter" v-else :size="16" class="shrink-0 text-muted-foreground" />
          <span class="min-w-0 flex-1 truncate text-left">{{ selected?.label ?? (active ? label : allLabel) }}</span>
          <ChevronDown :size="14" class="absolute right-3 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <Button v-if="active" variant="ghost" size="icon" class="absolute right-8 top-1/2 size-6 -translate-y-1/2" :aria-label="t('table.filters.clear', { filter: label })" :title="t('table.filters.clear', { filter: label })" @click="choose(defaultValue)">
        <X :size="14" />
      </Button>
    </div>
    <PopoverContent class="w-64 p-0" :side="inMenu ? 'right' : 'bottom'" align="start" :side-offset="inMenu ? 8 : 4">
      <Command>
        <CommandInput :placeholder="searchPlaceholder ?? t('table.filters.search', { filter: label })" />
        <CommandList>
          <CommandEmpty>{{ loading ? t('table.filters.loading') : (emptyLabel ?? t('table.filters.empty')) }}</CommandEmpty>
          <CommandGroup>
            <CommandItem :value="allLabel" @select="choose(defaultValue)">
              <span class="flex-1">{{ allLabel }}</span>
              <Check v-if="!active" :size="14" />
            </CommandItem>
            <CommandItem v-for="option in options" :key="option.value" :value="option.value" @select="choose(option.value)">
              <EntityAvatar v-if="option.avatarName" size="sm" :name="option.avatarName" :src="option.avatarUrl" />
              <component :is="option.icon" v-else-if="option.icon" :size="16" />
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate">{{ option.label }}</span>
                <span v-if="option.description" class="truncate text-xs text-muted-foreground">{{ option.description }}</span>
              </span>
              <span v-if="option.count != null" class="text-xs tabular-nums text-muted-foreground">{{ option.count }}</span>
              <Check v-if="value === option.value" :size="14" />
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>
</template>
