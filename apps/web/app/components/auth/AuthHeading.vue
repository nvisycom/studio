<script setup lang="ts">
/** A sign-in page's title, with an optional line under it. Centered under the mark. */
defineProps<{
	title: string;
	description?: string;
}>();
</script>

<template>
  <div class="mb-8 text-center">
    <h1 class="text-xl font-medium tracking-tight text-foreground">
      {{ title }}
    </h1>
    <p
      v-if="description"
      class="mx-auto mt-2 max-w-[19rem] text-sm leading-relaxed text-muted-foreground"
    >
      {{ description }}
    </p>
  </div>
</template>
