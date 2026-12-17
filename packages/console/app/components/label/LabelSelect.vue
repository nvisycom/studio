<script setup lang="ts">
import { ChevronsUpDown } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import LabelOptionList from "./LabelOptionList.vue";
import {
	Combobox,
	ComboboxAnchor,
	ComboboxInput,
	ComboboxList,
	ComboboxTrigger,
} from "#console/components/ui/combobox";

/**
 * A single-label picker over the label catalogue, or just the labels in
 * `only` when given. The model is the chosen label id, or "" for none. Compact
 * enough for a table row; labels are grouped by category and filtered by name.
 */
const { t } = useI18n();

defineOptions({ inheritAttrs: false });

const model = defineModel<string>({ default: "" });

const props = defineProps<{
	placeholder?: string;
	contentClass?: string;
	/** The labels to offer; every catalogue label when unset. */
	only?: readonly string[] | null;
}>();

const { sections: catalogue, labelName, isLoading } = useLabelOptions();
const sections = computed(() => {
	const only = props.only ? new Set(props.only) : null;
	if (!only) return catalogue.value;
	return catalogue.value.flatMap((section) => {
		const items = section.items.filter((item) => only.has(item.id));
		return items.length ? [{ ...section, items }] : [];
	});
});
</script>

<template>
  <Combobox v-model="model" :open-on-click="true">
    <ComboboxAnchor as-child>
      <ComboboxTrigger as-child>
        <Button
          v-bind="$attrs"
          variant="outline"
          size="sm"
          class="h-9 w-full justify-between gap-2 font-normal"
        >
          <span class="truncate" :class="{ 'text-muted-foreground': !model }">
            {{ model ? labelName(model) : (placeholder ?? t("common.labelSelect.placeholder")) }}
          </span>
          <ChevronsUpDown :size="14" class="shrink-0 text-muted-foreground" />
        </Button>
      </ComboboxTrigger>
    </ComboboxAnchor>

    <ComboboxList
      align="start"
      :class="contentClass ?? 'w-(--reka-popper-anchor-width) min-w-64'"
    >
      <!-- Keep this a pure search field: `display-value` returns "" so selecting
           a label doesn't write its name back into the input — which would then
           filter the list down to just that one label. -->
      <ComboboxInput
        :display-value="() => ''"
        :placeholder="t('common.labelPicker.search')"
      />
      <LabelOptionList
        :sections="sections"
        :label-name="labelName"
        :is-loading="isLoading"
        :selected="(id) => model === id"
      />
    </ComboboxList>
  </Combobox>
</template>
