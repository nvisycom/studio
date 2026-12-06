<script setup lang="ts">
/**
 * One section of a settings page: its heading and what it's for, an optional
 * action (its Save) beside them, then its rows in one bordered box, and a hint
 * below (`#hint` for one with a link). Rows are `SettingsRow`s, divided by the
 * box. The page spaces sections apart. A section without a title is just its
 * box, for a setting that names itself.
 */
defineProps<{
	title?: string;
	description?: string;
	hint?: string;
}>();
</script>

<template>
  <section>
    <div v-if="title || $slots.action" class="mb-2.5 flex items-end gap-4">
      <div class="min-w-0">
        <h2 v-if="title" class="text-[13px] font-medium text-foreground">{{ title }}</h2>
        <p v-if="description" class="mt-0.5 text-[13px] text-muted-foreground">
          {{ description }}
        </p>
      </div>
      <div v-if="$slots.action" class="ml-auto shrink-0">
        <slot name="action" />
      </div>
    </div>
    <div
      class="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60"
    >
      <slot />
    </div>
    <p v-if="hint || $slots.hint" class="mt-2 text-xs text-muted-foreground">
      <slot name="hint">{{ hint }}</slot>
    </p>
  </section>
</template>
