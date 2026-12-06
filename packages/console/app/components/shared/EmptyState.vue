<script setup lang="ts">
import type { Component, HTMLAttributes } from "vue";
import { cn } from "#console/utils/shadcn";

/**
 * The shared empty state: a thin-line icon and a title naming the situation,
 * centred in its container, with the one action that moves it on in the
 * default slot. A description is for what the title can't say alone, such as
 * why something failed. The data tables render it too, so "nothing here yet"
 * reads the same across the app.
 */
const props = defineProps<{
	icon: Component;
	title: string;
	description?: string;
	/** Smaller variant for a narrow panel (e.g. the studio inspector). */
	compact?: boolean;
	class?: HTMLAttributes["class"];
}>();
</script>

<template>
  <div
    :class="
      cn(
        'flex h-full flex-col items-center justify-center text-center',
        compact ? 'gap-1 p-6' : 'min-h-[240px] pt-12 pb-24',
        props.class,
      )
    "
  >
    <component
      :is="icon"
      :stroke-width="1.25"
      class="text-muted-foreground/60"
      :class="compact ? 'mb-2 size-7' : 'mb-4 size-10'"
    />
    <p class="text-[13px] font-medium text-foreground">{{ title }}</p>
    <p
      v-if="description"
      class="max-w-xs text-balance text-[13px] text-muted-foreground"
      :class="compact ? '' : 'mt-1'"
    >
      {{ description }}
    </p>
    <div
      v-if="$slots.default"
      class="flex flex-wrap justify-center gap-2"
      :class="compact ? 'mt-3' : 'mt-5'"
    >
      <slot />
    </div>
  </div>
</template>
