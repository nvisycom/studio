<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import { Checkbox } from "#console/components/ui/checkbox";

/**
 * A group's header in the findings list (a label, or a page when grouping by
 * page): a bulk redact/keep checkbox, the label's category dot, the name and
 * count, folding the group's rows away on click. The list renders it as a row
 * and again pinned to the top while its rows scroll past.
 */
defineProps<{
	name: string;
	count: number;
	/** The label's category, for its dot; unset for a page, which has none. */
	category?: string | null;
	/** Whether the group's findings will be redacted: all, none, or some. */
	checked: boolean | "indeterminate";
	collapsed: boolean;
}>();

const emit = defineEmits<{
	"toggle-fold": [];
	"toggle-redact": [];
}>();

const { t } = useI18n();
</script>

<template>
  <div class="group/label flex items-center">
    <div
      class="flex h-[1.875rem] flex-1 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-muted/50"
      @click="emit('toggle-fold')"
    >
      <Checkbox
        :model-value="checked"
        :aria-label="t('studio.audit.redactCategory', { name })"
        @click.stop
        @update:model-value="emit('toggle-redact')"
      />
      <button
        type="button"
        class="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left text-[13px]"
        :aria-expanded="!collapsed"
      >
        <span
          v-if="category !== undefined"
          class="category-dot size-1.5! shrink-0"
          :data-category="category ?? undefined"
          aria-hidden="true"
        />
        <span class="truncate font-medium text-foreground">{{ name }}</span>
        <span class="text-muted-foreground tabular-nums">{{ count }}</span>
        <ChevronRight
          :size="12"
          class="ml-auto shrink-0 text-muted-foreground opacity-0 transition-transform group-hover/label:opacity-100"
          :class="collapsed ? '' : 'rotate-90'"
        />
      </button>
    </div>
  </div>
</template>
