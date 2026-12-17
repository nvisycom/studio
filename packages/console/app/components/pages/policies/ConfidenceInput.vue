<script setup lang="ts">
import { Input } from "#console/components/ui/input";

/**
 * A confidence field: a 0–1 fraction, as confidence is shown everywhere. Empty
 * means unset.
 */
const model = defineModel<number | undefined>();

defineProps<{ placeholder?: string; label?: string }>();

/** The field's text back to a fraction; an empty field clears it. */
function parse(value: string | number): number | undefined {
	if (value === "") return undefined;
	const n = Number(value);
	return Number.isFinite(n) ? n : undefined;
}
</script>

<template>
  <Input
    class="w-24 tabular-nums"
    :model-value="model"
    type="number"
    min="0"
    max="1"
    step="0.05"
    :placeholder="placeholder"
    :aria-label="label"
    @update:model-value="(v: string | number) => (model = parse(v))"
  />
</template>
