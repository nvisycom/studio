<script setup lang="ts">
import { Check, Clock, Minus } from "@lucide/vue";
import type { CertificateTone } from "#console/utils/certificates";

/**
 * A certificate's status as the PDF prints it: a filled disc, then the word.
 * A settled certificate takes the certificate's blue accent, shared with its
 * verification link; one awaiting a review is amber, and one replaced by a
 * later approval is muted.
 */
withDefaults(defineProps<{ label: string; tone?: CertificateTone }>(), {
	tone: "done",
});
</script>

<template>
  <span class="flex items-center gap-1.5">
    <span
      class="flex size-4 shrink-0 items-center justify-center rounded-full"
      :class="{
        'bg-indigo-500 text-white dark:bg-indigo-400 dark:text-background':
          tone === 'done',
        'bg-amber-500 text-white dark:bg-amber-400 dark:text-background':
          tone === 'pending',
        'bg-muted-foreground/40 text-background': tone === 'superseded',
      }"
      aria-hidden="true"
    >
      <Check v-if="tone === 'done'" :size="11" :stroke-width="3" />
      <Clock v-else-if="tone === 'pending'" :size="11" :stroke-width="3" />
      <Minus v-else :size="11" :stroke-width="3" />
    </span>
    {{ label }}
  </span>
</template>
