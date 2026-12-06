<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";

/**
 * A page's place in the app header: each step a muted link (or text), the
 * last in the foreground. A `#last` slot replaces the last step, for one
 * that's a control (the studio's document menu). Every step truncates when the
 * header narrows, its full text in the tooltip.
 */
export interface BreadcrumbStep {
	label: string;
	to?: string;
	/** Set in mono, for a reference such as a certificate number. */
	mono?: boolean;
}

const props = defineProps<{
	label: string;
	steps: BreadcrumbStep[];
}>();
const slots = useSlots();

/** The step for the current page: the last, unless a `#last` slot follows. */
const isCurrent = (index: number) =>
	index === props.steps.length - 1 && !slots.last;
</script>

<template>
  <nav :aria-label="label" class="flex min-w-0 items-center gap-1.5 text-sm">
    <template v-for="(step, index) in steps" :key="index">
      <ChevronRight
        v-if="index > 0"
        :size="12"
        class="shrink-0 text-muted-foreground/60"
        aria-hidden="true"
      />
      <NuxtLink
        v-if="step.to"
        :to="step.to"
        class="min-w-0 truncate text-muted-foreground hover:text-foreground"
        :title="step.label"
      >
        {{ step.label }}
      </NuxtLink>
      <span
        v-else
        class="truncate"
        :class="[
          isCurrent(index) ? 'text-foreground' : 'text-muted-foreground',
          step.mono && 'font-mono text-xs',
        ]"
        :title="step.label"
        :aria-current="isCurrent(index) ? 'page' : undefined"
      >
        {{ step.label }}
      </span>
    </template>
    <template v-if="$slots.last">
      <ChevronRight
        v-if="steps.length"
        :size="12"
        class="shrink-0 text-muted-foreground/60"
        aria-hidden="true"
      />
      <slot name="last" />
    </template>
  </nav>
</template>
