<script setup lang="ts">
import type { CheckboxRootEmits, CheckboxRootProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { Check, Minus } from "@lucide/vue";
import { CheckboxIndicator, CheckboxRoot, useForwardPropsEmits } from "reka-ui";
import { cn } from "#console/utils/shadcn";

const props = defineProps<
	CheckboxRootProps & { class?: HTMLAttributes["class"] }
>();
const emits = defineEmits<CheckboxRootEmits>();

const delegatedProps = reactiveOmit(props, "class");

const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <CheckboxRoot
    data-slot="checkbox"
    v-bind="forwarded"
    :class="
      cn('peer group/checkbox border-muted-foreground/40 data-[state=checked]:bg-signal data-[state=checked]:text-white data-[state=checked]:border-signal dark:data-[state=checked]:text-background data-[state=indeterminate]:bg-signal data-[state=indeterminate]:text-white data-[state=indeterminate]:border-signal focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive size-3.5 shrink-0 rounded-[4px] border transition-shadow outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50',
         props.class)"
  >
    <CheckboxIndicator
      data-slot="checkbox-indicator"
      class="flex items-center justify-center text-current transition-none"
    >
      <slot>
        <Minus
          class="hidden size-3 group-data-[state=indeterminate]/checkbox:block"
          :stroke-width="3"
        />
        <Check
          class="size-3 group-data-[state=indeterminate]/checkbox:hidden"
          :stroke-width="3"
        />
      </slot>
    </CheckboxIndicator>
  </CheckboxRoot>
</template>
