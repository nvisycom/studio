<script setup lang="ts">
import { SlidersHorizontal } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuTrigger,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuCheckboxItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
} from "#console/components/ui/dropdown-menu";
const props = defineProps<{
	columns: {
		key: string;
		label: string;
		visible: boolean;
		hideable: boolean;
	}[];
}>();
const density = defineModel<"comfortable" | "compact">("density", {
	default: "comfortable",
});
const emit = defineEmits<{ toggleColumn: [key: string] }>();
const { t } = useI18n();
const visibleCount = computed(
	() => props.columns.filter((column) => column.visible).length,
);
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" size="sm" class="gap-1.5 text-muted-foreground"><SlidersHorizontal :size="14" />{{ t("table.view.title") }}</Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-56">
      <!-- A table's own display options (its ordering) lead the menu. -->
      <template v-if="$slots.default">
        <slot />
        <DropdownMenuSeparator />
      </template>
      <DropdownMenuLabel>{{ t("table.view.columns") }}</DropdownMenuLabel>
      <DropdownMenuCheckboxItem v-for="column in columns" :key="column.key" :model-value="column.visible" :disabled="!column.hideable || (column.visible && visibleCount === 1)" @update:model-value="emit('toggleColumn', column.key)" @select.prevent>
        {{ column.label }}
      </DropdownMenuCheckboxItem>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>{{ t("table.view.density") }}</DropdownMenuLabel>
      <DropdownMenuRadioGroup v-model="density">
        <DropdownMenuRadioItem value="comfortable">{{ t("table.view.comfortable") }}</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="compact">{{ t("table.view.compact") }}</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
