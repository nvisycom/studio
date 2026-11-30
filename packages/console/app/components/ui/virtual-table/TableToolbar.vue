<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from "vue";
import { useResizeObserver } from "@vueuse/core";
import { ListFilter, X } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#console/components/ui/popover";
defineProps<{ activeFilters?: number }>();
const emit = defineEmits<{ reset: [] }>();
const { t } = useI18n();
const toolbarRef = ref<HTMLElement | null>(null);
const width = ref(0);
let resizeFrame: number | undefined;
useResizeObserver(toolbarRef, ([entry]) => {
	const nextWidth = entry?.contentRect.width ?? 0;
	if (resizeFrame != null) cancelAnimationFrame(resizeFrame);
	resizeFrame = requestAnimationFrame(() => {
		width.value = nextWidth;
	});
});
onScopeDispose(() => {
	if (resizeFrame != null) cancelAnimationFrame(resizeFrame);
});
const wide = computed(() => width.value >= 768);
const filtersOpen = ref(false);
watch(wide, (value) => {
	if (value) filtersOpen.value = false;
});
</script>

<template>
  <div ref="toolbarRef" class="flex min-w-0 items-center gap-2" role="group" :aria-label="t('table.filters.label')">
    <div v-if="$slots.search" class="min-w-0 flex-1 md:max-w-72"><slot name="search" /></div>
    <div v-if="$slots.default" class="flex min-w-0 items-center gap-2"><slot /></div>
    <template v-if="$slots.filters">
      <div v-if="wide" class="flex min-w-0 items-center gap-2"><slot name="filters" /></div>
      <Popover v-else v-model:open="filtersOpen">
        <PopoverTrigger as-child>
          <Button variant="outline" size="sm" class="shrink-0 gap-1.5">
            <ListFilter :size="14" />{{ t("table.filters.button") }}
            <span v-if="activeFilters" class="rounded bg-muted px-1.5 text-xs tabular-nums">{{ activeFilters }}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" class="flex w-72 flex-col gap-2 [&>*]:w-full">
          <slot name="filters" />
          <Button v-if="activeFilters" variant="ghost" size="sm" @click="emit('reset')"><X :size="14" />{{ t("table.filters.reset") }}</Button>
        </PopoverContent>
      </Popover>
    </template>
    <Button v-if="activeFilters && wide" variant="ghost" size="icon-sm" class="shrink-0 text-muted-foreground" :aria-label="t('table.filters.reset')" :title="t('table.filters.reset')" @click="emit('reset')">
      <X :size="14" />
    </Button>
    <div v-if="$slots.actions" class="ml-auto flex shrink-0 items-center gap-2"><slot name="actions" /></div>
  </div>
</template>
