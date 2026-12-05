<script setup lang="ts">
/**
 * A record's page (a certificate, a review): the record itself in a readable
 * centred column, and its details in a panel beside it on wide screens, below
 * it on narrow ones.
 */
defineProps<{
	/** Names the details panel for assistive tech. */
	asideLabel: string;
}>();
</script>

<template>
  <div class="flex flex-1 flex-col lg:flex-row">
    <article class="min-w-0 flex-1 px-6 py-10 sm:px-14">
      <div class="mx-auto max-w-[45rem]">
        <slot />
      </div>
    </article>
    <aside
      :aria-label="asideLabel"
      class="shrink-0 border-t border-border/60 px-5 py-6 text-[13px] lg:w-80 lg:border-t-0 lg:border-l"
    >
      <slot name="aside" />
    </aside>
  </div>
</template>
