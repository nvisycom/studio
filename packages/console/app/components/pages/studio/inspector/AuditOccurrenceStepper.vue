<script setup lang="ts">
import { ChevronDown, ChevronUp } from "@lucide/vue";

/**
 * Previous/next through a repeated value's occurrences, for a findings-list row
 * that stands for several. While one of them is focused, it says which
 * (`2/3`); the row decides when the buttons show.
 */
defineProps<{
	/** The focused occurrence's place among them (1-based), when one is. */
	position?: number;
	count: number;
}>();

const emit = defineEmits<{
	previous: [];
	next: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div class="flex shrink-0 items-center">
    <span
      v-if="position"
      class="px-1 text-xs tabular-nums text-muted-foreground"
    >
      {{ position }}/{{ count }}
    </span>
    <button
      type="button"
      class="rounded p-1 text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
      :title="t('studio.audit.previousOccurrence')"
      :aria-label="t('studio.audit.previousOccurrence')"
      @click.stop="emit('previous')"
    >
      <ChevronUp :size="13" />
    </button>
    <button
      type="button"
      class="rounded p-1 text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
      :title="t('studio.audit.nextOccurrence')"
      :aria-label="t('studio.audit.nextOccurrence')"
      @click.stop="emit('next')"
    >
      <ChevronDown :size="13" />
    </button>
  </div>
</template>
