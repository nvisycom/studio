<script setup lang="ts">
import type { TabsTriggerProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { TabsTrigger, useForwardProps } from "reka-ui";
import { cn } from "#console/utils/shadcn";

const props = defineProps<
	TabsTriggerProps & { class?: HTMLAttributes["class"] }
>();

const delegatedProps = reactiveOmit(props, "class");

const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <TabsTrigger
    data-slot="tabs-trigger"
    v-bind="forwardedProps"
    :class="
      cn(
        'data-[state=active]:border-border data-[state=active]:bg-muted/60 focus-visible:ring-ring/40 text-muted-foreground data-[state=active]:text-foreground inline-flex h-[1.625rem] items-center justify-center gap-1.5 rounded-md border border-transparent px-2.5 text-xs font-normal whitespace-nowrap transition-colors focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50 hover:bg-muted/60 hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=\'size-\'])]:size-4',
        props.class,
      )
    "
  >
    <slot />
  </TabsTrigger>
</template>
