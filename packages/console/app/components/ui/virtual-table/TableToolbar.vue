<script setup lang="ts">
import { computed, onScopeDispose, provide, ref, watch } from "vue";
import { TABLE_FILTER_MENU } from "./menu";
import { useResizeObserver } from "@vueuse/core";
import { ListFilter, X } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#console/components/ui/popover";
const props = defineProps<{
	activeFilters?: number;
	/**
	 * In the app header: filters fold behind one Filter button whatever the
	 * width, and the search stays narrow.
	 */
	inHeader?: boolean;
}>();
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
const wide = computed(() => !props.inHeader && width.value >= 768);
const filtersOpen = ref(false);
provide(
	TABLE_FILTER_MENU,
	computed(() => !wide.value),
);
watch(wide, (value) => {
	if (value) filtersOpen.value = false;
});
</script>

<template>
  <!-- Controls in the toolbar are compact (28px, 13px text) whichever page
       supplies them, so every table's toolbar reads the same. -->
  <div
    ref="toolbarRef"
    class="flex min-w-0 items-center gap-1.5 text-[13px] [&_[data-slot=button]:not([class*=size-])]:h-7 [&_[data-slot=button]]:text-[13px] [&_[data-slot=input]]:h-7 [&_[data-slot=input]]:text-[13px] [&_[data-slot=select-trigger]]:h-7! [&_[data-slot=select-trigger]]:text-[13px]"
    role="group"
    :aria-label="t('table.filters.label')"
  >
    <div v-if="$slots.search" class="min-w-0" :class="inHeader ? 'w-44' : 'flex-1 md:max-w-72'"><slot name="search" /></div>
    <div v-if="$slots.default" class="flex min-w-0 items-center gap-2"><slot /></div>
    <template v-if="$slots.filters">
      <div v-if="wide" class="flex min-w-0 items-center gap-2"><slot name="filters" /></div>
      <Popover v-else v-model:open="filtersOpen">
        <PopoverTrigger as-child>
          <Button
            :variant="activeFilters ? 'outline' : 'ghost'"
            size="sm"
            class="shrink-0 gap-1.5"
            :class="!activeFilters && 'text-muted-foreground'"
          >
            <ListFilter :size="14" />{{ t("table.filters.button") }}
            <span v-if="activeFilters" class="tabular-nums text-muted-foreground">{{ activeFilters }}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          :align="inHeader ? 'end' : 'start'"
          class="flex w-64 flex-col gap-1 p-1 [&>*:not(button)]:w-full"
        >
          <slot name="filters" />
          <button
            v-if="activeFilters"
            type="button"
            class="mt-0.5 flex h-7 items-center gap-2 rounded-sm border-t border-border/60 px-2 pt-0.5 text-left text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground"
            @click="emit('reset')"
          >
            <X :size="13" />{{ t("table.filters.reset") }}
          </button>
        </PopoverContent>
      </Popover>
    </template>
    <Button v-if="activeFilters && wide" variant="ghost" size="icon-sm" class="shrink-0 text-muted-foreground" :aria-label="t('table.filters.reset')" :title="t('table.filters.reset')" @click="emit('reset')">
      <X :size="14" />
    </Button>
    <div v-if="$slots.actions" class="flex shrink-0 items-center gap-1" :class="!inHeader && 'ml-auto'"><slot name="actions" /></div>
  </div>
</template>
