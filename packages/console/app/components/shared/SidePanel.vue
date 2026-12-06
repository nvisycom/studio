<script setup lang="ts">
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "#console/components/ui/sheet";

/**
 * The frame every right-hand sheet shares: a title and description over a
 * hairline, the body scrolling under it, and the footer's actions pinned below.
 * The `#description` slot replaces the description when it needs more than
 * text; `#trigger` is the control that opens it, when the sheet owns one.
 */
const open = defineModel<boolean>("open", { required: true });

defineProps<{
	title: string;
	description?: string;
}>();

const slots = defineSlots<{
	default(): unknown;
	description?(): unknown;
	footer?(): unknown;
	trigger?(): unknown;
}>();
</script>

<template>
  <Sheet v-model:open="open">
    <slot name="trigger" />
    <SheetContent
      side="right"
      class="flex w-full flex-col gap-0 p-0 sm:max-w-md"
    >
      <SheetHeader class="gap-1 border-b border-border/60 px-5 py-4">
        <SheetTitle class="truncate">{{ title }}</SheetTitle>
        <SheetDescription v-if="slots.description" as-child>
          <div><slot name="description" /></div>
        </SheetDescription>
        <SheetDescription v-else-if="description">
          {{ description }}
        </SheetDescription>
      </SheetHeader>

      <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <slot />
      </div>

      <SheetFooter
        v-if="slots.footer"
        class="flex-row flex-wrap items-center gap-2 border-t border-border/60 px-5 py-3"
      >
        <slot name="footer" />
      </SheetFooter>
    </SheetContent>
  </Sheet>
</template>
