<script setup lang="ts" generic="T extends string">
import { Check, ChevronDown } from "@lucide/vue";
import { computed } from "vue";
import { RadioGroupItem, RadioGroupRoot } from "reka-ui";
import { Button } from "#console/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#console/components/ui/dropdown-menu";
import { MENU_ROW_CLASS, useInFilterMenu } from "./menu";

/**
 * One property of a table's filters. Inside the Filter menu it reads as its
 * name, then its options as rows, the chosen one checked (a radio group:
 * arrow keys move the choice, Tab leaves it).
 * In a toolbar row it is a compact dropdown naming the chosen option.
 */
const props = defineProps<{
	label: string;
	options: { value: T; label: string }[];
}>();

const model = defineModel<T>({ required: true });
const inMenu = useInFilterMenu(true);

const chosen = computed(
	() =>
		props.options.find((option) => option.value === model.value)?.label ??
		props.label,
);
</script>

<template>
  <RadioGroupRoot
    v-if="inMenu"
    v-model="model"
    :aria-label="label"
    class="flex flex-col"
  >
    <p class="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">{{ label }}</p>
    <RadioGroupItem
      v-for="option in options"
      :key="option.value"
      :value="option.value"
      :class="MENU_ROW_CLASS"
    >
      <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
      <Check v-if="model === option.value" :size="14" class="shrink-0" />
    </RadioGroupItem>
  </RadioGroupRoot>

  <DropdownMenu v-else>
    <DropdownMenuTrigger as-child>
      <Button variant="outline" size="sm" class="shrink-0 gap-1.5 font-normal" :aria-label="label">
        <span class="text-muted-foreground">{{ label }}</span>
        <span class="max-w-36 truncate">{{ chosen }}</span>
        <ChevronDown :size="13" class="text-muted-foreground" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" class="w-52">
      <DropdownMenuItem
        v-for="option in options"
        :key="option.value"
        class="gap-2"
        @select="model = option.value"
      >
        <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
        <Check v-if="model === option.value" :size="14" class="shrink-0" />
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
