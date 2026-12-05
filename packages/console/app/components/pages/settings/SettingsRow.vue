<script setup lang="ts">
/**
 * One setting: its name and what it does on the left, its control on the
 * right. `for` ties the name to the control's id.
 */
defineProps<{
	label?: string;
	description?: string;
	for?: string;
}>();
</script>

<template>
  <div class="flex flex-wrap items-center gap-4 px-4 py-3.5 text-[13px]">
    <div class="min-w-0 flex-[1_1_17.5rem]">
      <label v-if="$props.for" :for="$props.for" class="block font-medium text-foreground">
        <slot name="label">{{ label }}</slot>
      </label>
      <p v-else class="flex items-center gap-2 font-medium text-foreground">
        <slot name="label">{{ label }}</slot>
      </p>
      <p v-if="description || $slots.description" class="mt-0.5 text-muted-foreground">
        <slot name="description">{{ description }}</slot>
      </p>
    </div>
    <div class="shrink-0">
      <slot />
    </div>
  </div>
</template>
