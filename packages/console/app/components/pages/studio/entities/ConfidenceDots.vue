<script setup lang="ts">
import type { ConfidenceLevel } from "#console/composables/useConfidenceFormat";
/**
 * A confidence at a glance: three dots, more of them filled the surer the
 * detection is. Given a `value`, the exact number is in the tooltip and the
 * accessible name; given just a `level`, the dots only illustrate it (a filter
 * option names the level itself).
 */
const props = defineProps<{ value?: number; level?: ConfidenceLevel }>();

const { t } = useI18n();
const formatConfidence = useConfidenceFormat();

const filled = computed(() => props.level ?? confidenceLevel(props.value ?? 0));
const label = computed(() =>
	props.value == null
		? undefined
		: t("studio.audit.detail.confidenceValue", {
				value: formatConfidence(props.value),
			}),
);
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center gap-0.5"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    :title="label"
  >
    <span
      v-for="dot in 3"
      :key="dot"
      class="size-1 rounded-full"
      :class="dot <= filled ? 'bg-muted-foreground' : 'bg-muted-foreground/25'"
    />
  </span>
</template>
