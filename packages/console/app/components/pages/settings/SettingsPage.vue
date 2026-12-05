<script setup lang="ts">
/**
 * A settings page: one centred column with the page's title and what it's
 * for, then its sections. `wide` gives a page with a table more room.
 */
defineProps<{
	title: string;
	description?: string;
	wide?: boolean;
}>();
</script>

<template>
  <div
    class="mx-auto w-full px-6 pt-14 pb-16"
    :class="wide ? 'max-w-3xl' : 'max-w-[40rem]'"
  >
    <h1 class="text-[1.375rem] font-semibold tracking-tight text-foreground">
      {{ title }}
    </h1>
    <p v-if="description" class="mt-1.5 text-sm text-muted-foreground">
      {{ description }}
    </p>
    <!-- The sections, evenly spaced. -->
    <div class="mt-9 flex flex-col gap-9">
      <slot />
    </div>
  </div>
</template>
