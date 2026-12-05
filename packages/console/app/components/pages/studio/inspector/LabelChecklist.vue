<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import { Checkbox } from "#console/components/ui/checkbox";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "#console/components/ui/collapsible";

/**
 * An inline, category-grouped checklist of the built-in label catalogue — the
 * same look as the audit list (a category colour dot, a collapsible group with a
 * count, a checkbox per label), so a reviewer scans the possible entity types
 * fast and ticks what to detect. The model is the list of selected label ids.
 *
 * Unlike the tag-field `LabelPicker`, every label is visible at once (grouped),
 * which is what makes it quick to scan — fitting a "what should I detect?" step.
 */
const { t } = useI18n();

const model = defineModel<string[]>({ default: () => [] });

// The catalogue grouped by category (uncategorized last), plus a name resolver.
const { sections, labelName, isLoading } = useLabelOptions(() => []);

// The category a section belongs to, for the colour dot + header name. The
// option sections key catalogue groups as `cat:<category>` (or `uncategorized`).
function sectionCategory(key: string): string | null {
	return key.startsWith("cat:") ? key.slice(4) : null;
}
function categoryName(category: string | null): string {
	if (!category) return t("studio.audit.uncategorized");
	const key = `studio.audit.categories.${category}`;
	const name = t(key);
	return name === key ? category : name;
}

const selected = (id: string) => model.value.includes(id);
function toggle(id: string, checked: boolean | "indeterminate") {
	model.value =
		checked === true
			? [...model.value, id]
			: model.value.filter((v) => v !== id);
}

// How many of a section's labels are selected, for the header count + the
// group checkbox's tri-state.
function sectionSelectedCount(items: { id: string }[]): number {
	return items.reduce((n, l) => n + (selected(l.id) ? 1 : 0), 0);
}
function sectionState(items: { id: string }[]): boolean | "indeterminate" {
	const n = sectionSelectedCount(items);
	return n === 0 ? false : n === items.length ? true : "indeterminate";
}
function toggleSection(
	items: { id: string }[],
	checked: boolean | "indeterminate",
) {
	const ids = items.map((l) => l.id);
	model.value =
		checked === true
			? [...new Set([...model.value, ...ids])]
			: model.value.filter((v) => !ids.includes(v));
}
</script>

<template>
  <div class="@container">
    <p v-if="isLoading" class="px-2 py-2 text-[13px] text-muted-foreground">
      {{ t("common.labelPicker.loading") }}
    </p>
    <Collapsible
      v-for="section in sections"
      :key="section.key"
      :default-open="true"
      class="group/category py-0.5"
    >
      <!-- Category row: a bulk checkbox, then the collapse trigger with the
           colour dot, name, and how many of its labels are picked. -->
      <div class="flex h-[1.875rem] items-center gap-2 rounded-md px-2 hover:bg-muted/50">
        <Checkbox
          :model-value="sectionState(section.items)"
          :aria-label="categoryName(sectionCategory(section.key))"
          @update:model-value="(v) => toggleSection(section.items, v)"
        />
        <CollapsibleTrigger
          class="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
        >
          <span
            class="category-dot size-1.5! shrink-0"
            :data-category="sectionCategory(section.key) ?? undefined"
            aria-hidden="true"
          />
          <span class="truncate font-medium text-foreground">
            {{
              sectionCategory(section.key)
                ? categoryName(sectionCategory(section.key))
                : (section.label ?? categoryName(null))
            }}
          </span>
          <span class="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
            {{
              t("studio.detections.countOf", {
                n: sectionSelectedCount(section.items),
                total: section.items.length,
              })
            }}
          </span>
          <ChevronRight
            :size="12"
            class="shrink-0 text-muted-foreground opacity-0 transition-transform group-hover/category:opacity-100 group-data-[state=open]/category:rotate-90"
          />
        </CollapsibleTrigger>
      </div>

      <CollapsibleContent>
        <!-- Two columns once the panel is wide enough (container query). The
             grid lives on a plain div: reka's content element drives the
             expand/collapse animation and shouldn't also be the grid. -->
        <div class="grid grid-cols-1 gap-x-2 @md:grid-cols-2">
          <label
            v-for="label in section.items"
            :key="label.id"
            class="flex h-7 cursor-pointer items-center gap-2 rounded-md pr-2 pl-6 text-[13px] hover:bg-muted/50"
          >
            <Checkbox
              class="shrink-0"
              :model-value="selected(label.id)"
              @update:model-value="(v) => toggle(label.id, v)"
            />
            <span class="truncate">{{ labelName(label.id) }}</span>
          </label>
        </div>
      </CollapsibleContent>
    </Collapsible>
  </div>
</template>
