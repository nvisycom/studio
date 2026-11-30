<script setup lang="ts">
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";
const role = defineModel<string>("role", { required: true });
const sorting = defineModel<string>("sorting", { required: true });
defineProps<{
	roleFilters: { value: string; label: string }[];
	sortingOptions: { value: string; label: string }[];
}>();
const { t } = useI18n();
</script>
<template>
  <!-- Role Filter -->
  <Select v-model="role">
    <SelectTrigger class="h-8 w-[160px] text-sm">
      <SelectValue :placeholder="t('members.filters.anyRole')" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="filter in roleFilters"
        :key="filter.value"
        :value="filter.value"
        class="text-sm font-normal"
      >
        {{ filter.label }}
      </SelectItem>
    </SelectContent>
  </Select>

  <!-- Sorting -->
  <Select v-model="sorting">
    <SelectTrigger class="h-8 w-[160px] text-sm">
      <SelectValue :placeholder="t('members.filters.sortBy')" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="option in sortingOptions"
        :key="option.value"
        :value="option.value"
        class="text-sm font-normal"
      >
        {{ option.label }}
      </SelectItem>
    </SelectContent>
  </Select>
</template>
