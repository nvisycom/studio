<script setup lang="ts">
import { Loader2 } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#console/components/ui/dialog";

withDefaults(
	defineProps<{
		title: string;
		description: string;
		confirmLabel: string;
		cancelLabel: string;
		/** Disables the confirm button and shows a spinner. */
		isLoading?: boolean;
		/** Holds the confirm button back, e.g. until a typed name matches. */
		confirmDisabled?: boolean;
		/** Confirm button variant; destructive by default. */
		variant?: "destructive" | "default";
	}>(),
	{
		isLoading: false,
		confirmDisabled: false,
		variant: "destructive",
	},
);

const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ confirm: [] }>();
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-w-md">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>{{ description }}</DialogDescription>
      </DialogHeader>

      <!-- Optional details supplied by the caller: what's affected, or a
           field to confirm with. -->
      <div v-if="$slots.details" class="min-w-0">
        <slot name="details" />
      </div>

      <DialogFooter>
        <Button size="sm" variant="ghost" @click="open = false">
          {{ cancelLabel }}
        </Button>
        <Button
          size="sm"
          :variant="variant"
          :disabled="isLoading || confirmDisabled"
          @click="emit('confirm')"
        >
          <Loader2 v-if="isLoading" :size="14" class="animate-spin" />
          {{ confirmLabel }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
