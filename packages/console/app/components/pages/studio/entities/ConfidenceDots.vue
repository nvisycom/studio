<script setup lang="ts">
/**
 * A confidence at a glance: three dots, more of them filled the surer the
 * detection is. The exact value is in the tooltip and the accessible name.
 */
const props = defineProps<{ value: number }>();

const { t } = useI18n();
const formatConfidence = useConfidenceFormat();

/** The lowest confidence that fills two dots, then three. */
const TIERS = [0.6, 0.85];

const filled = computed(
	() => 1 + TIERS.filter((tier) => props.value >= tier).length,
);
const label = computed(() =>
	t("studio.audit.detail.confidenceValue", {
		value: formatConfidence(props.value),
	}),
);
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center gap-0.5"
    role="img"
    :aria-label="label"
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
