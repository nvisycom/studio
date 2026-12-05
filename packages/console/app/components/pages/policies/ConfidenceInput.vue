<script setup lang="ts">
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	InputGroupText,
} from "#console/components/ui/input-group";

/**
 * A confidence as a percentage field: the model holds 0–1, the field shows
 * 0–100 with a % suffix. Empty means unset.
 */
const model = defineModel<number | undefined>();

defineProps<{ placeholder?: string; label?: string }>();
</script>

<template>
  <InputGroup class="w-28">
    <InputGroupInput
      :model-value="toConfidencePercent(model)"
      type="number"
      min="0"
      max="100"
      step="5"
      :placeholder="placeholder"
      :aria-label="label"
      @update:model-value="(v: string | number) => (model = fromConfidencePercent(v))"
    />
    <InputGroupAddon align="inline-end">
      <InputGroupText>%</InputGroupText>
    </InputGroupAddon>
  </InputGroup>
</template>
