<script setup lang="ts">
/**
 * A documents group's mark, drawn as the stage reads at a glance: a dashed ring
 * not yet detected, a plain ring to redact, a half-filled amber ring awaiting a
 * review, a filled check once redacted, and a red cross where detection failed.
 */
export type DocumentGroup =
	| "review"
	| "redact"
	| "new"
	| "failed"
	| "done"
	| "other";

defineProps<{ group: DocumentGroup }>();
</script>

<template>
  <svg
    v-if="group !== 'other'"
    width="14"
    height="14"
    viewBox="0 0 14 14"
    class="shrink-0"
    aria-hidden="true"
  >
    <template v-if="group === 'new'">
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="none"
        class="stroke-muted-foreground"
        stroke-width="1.5"
        stroke-dasharray="2.2 2"
      />
    </template>
    <template v-else-if="group === 'redact'">
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="none"
        class="stroke-muted-foreground"
        stroke-width="1.5"
      />
    </template>
    <template v-else-if="group === 'review'">
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="none"
        class="stroke-amber-500"
        stroke-width="1.5"
      />
      <path d="M7 3.5a3.5 3.5 0 0 1 0 7z" class="fill-amber-500" />
    </template>
    <template v-else-if="group === 'done'">
      <circle
        cx="7"
        cy="7"
        r="6.25"
        class="fill-signal"
      />
      <path
        d="m4.4 7.1 1.8 1.8 3.4-3.6"
        fill="none"
        class="stroke-white dark:stroke-background"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </template>
    <template v-else>
      <circle cx="7" cy="7" r="6.25" class="fill-red-500" />
      <path
        d="m4.9 4.9 4.2 4.2m0-4.2-4.2 4.2"
        fill="none"
        class="stroke-white"
        stroke-width="1.5"
        stroke-linecap="round"
      />
    </template>
  </svg>
</template>
