<script setup lang="ts">
import type { Component } from "vue";
import { Check, Plus, Search, X } from "@lucide/vue";
import { MENU_ROW_CLASS } from "#console/components/ui/virtual-table/menu";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#console/components/ui/popover";

/**
 * One scope property of a detection, as a chip: "Any jurisdiction" until values
 * are chosen, then the first two ("US, DE +1"). It opens a searchable list to
 * tick values, add one typed by hand (normalised), or clear them all.
 */
const props = defineProps<{
	icon: Component;
	/** The chip's text when nothing is chosen, e.g. "Any jurisdiction". */
	anyLabel: string;
	/** The list's name, for its search field and the clear row. */
	label: string;
	options: { value: string; label: string }[];
	placeholder: string;
	/** Turns typed text into a value, e.g. "us" → "US". */
	normalize: (raw: string) => string;
}>();

const model = defineModel<string[]>({ default: () => [] });
const { t } = useI18n();

const term = ref("");
const open = ref(false);
watch(open, (isOpen) => {
	if (!isOpen) term.value = "";
});

const chipText = computed(() => listSummary(model.value) || props.anyLabel);

// Chosen values first, then the rest; both narrowed by the search.
const filtered = computed(() => {
	const q = term.value.trim().toLowerCase();
	const matches = props.options.filter(
		(option) =>
			!q ||
			option.value.toLowerCase().includes(q) ||
			option.label.toLowerCase().includes(q),
	);
	const chosen = new Set(model.value);
	return [
		...matches.filter((o) => chosen.has(o.value)),
		...matches.filter((o) => !chosen.has(o.value)),
	];
});

// A typed value not among the options, offered as its own row.
const custom = computed(() => {
	const value = props.normalize(term.value);
	if (!value) return null;
	const known = props.options.some((o) => o.value === value);
	return known || model.value.includes(value) ? null : value;
});

function toggle(value: string) {
	model.value = model.value.includes(value)
		? model.value.filter((v) => v !== value)
		: [...model.value, value];
}
// Enter takes the exact code typed first ("us" → US, not Australia), then a
// value to add by hand, then the first match.
function onEnter() {
	const exact = props.normalize(term.value);
	if (exact && props.options.some((o) => o.value === exact)) {
		toggle(exact);
		term.value = "";
	} else if (custom.value) addCustom();
	else if (filtered.value[0]) toggle(filtered.value[0].value);
}
function addCustom() {
	if (!custom.value) return;
	model.value = [...model.value, custom.value];
	term.value = "";
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        class="flex h-[1.625rem] max-w-full items-center gap-1.5 rounded-md border px-2 text-xs hover:bg-muted/60 data-[state=open]:border-ring"
        :class="
          model.length
            ? 'border-border text-foreground'
            : 'border-border text-muted-foreground'
        "
      >
        <component :is="icon" :size="13" class="shrink-0 text-muted-foreground" />
        <span class="truncate">{{ chipText }}</span>
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" class="w-64 p-0">
      <label class="flex h-9 items-center gap-2 border-b border-border/60 px-2.5 text-muted-foreground">
        <Search :size="13" class="shrink-0" />
        <span class="sr-only">{{ label }}</span>
        <input
          v-model="term"
          type="text"
          :placeholder="placeholder"
          class="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
          @keydown.enter.prevent="onEnter"
        />
      </label>
      <div class="max-h-64 overflow-y-auto p-1">
        <button
          v-if="custom"
          type="button"
          :class="MENU_ROW_CLASS"
          @click="addCustom"
        >
          <Plus :size="13" class="shrink-0 text-muted-foreground" />
          {{ t("studio.detections.scope.addValue") }} {{ custom }}
        </button>
        <button
          v-for="option in filtered"
          :key="option.value"
          type="button"
          role="menuitemcheckbox"
          :aria-checked="model.includes(option.value)"
          :class="MENU_ROW_CLASS"
          @click="toggle(option.value)"
        >
          <span class="min-w-7 max-w-12 shrink-0 truncate text-[11px] text-muted-foreground">{{ option.value }}</span>
          <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
          <Check v-if="model.includes(option.value)" :size="14" class="shrink-0" />
        </button>
      </div>
      <button
        v-if="model.length"
        type="button"
        class="flex h-8 w-full items-center gap-2 border-t border-border/60 px-2.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        @click="model = []"
      >
        <X :size="12" />
        {{ t("studio.detections.scope.clear", { name: label.toLowerCase() }) }}
      </button>
    </PopoverContent>
  </Popover>
</template>
