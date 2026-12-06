<script setup lang="ts">
import { Upload, Loader2, Trash2 } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	SettingsRow,
	SettingsSection,
} from "#console/components/pages/settings";
import EntityAvatar from "./EntityAvatar.vue";

/**
 * An avatar setting, as a settings row in its own box: what it's for on the
 * left; remove, then the avatar (click to upload) on the right; a hint below.
 */
defineProps<{
	/** Name the avatar derives its initials/gradient from. */
	name: string;
	/** Resolved image URL, or undefined to show the gradient fallback. */
	src?: string;
	label: string;
	description: string;
	footer: string;
	/** Accessible label for the remove button. */
	removeLabel: string;
	isUploading?: boolean;
	isDeleting?: boolean;
}>();

const emit = defineEmits<{
	/** Open the file picker (upload). */
	pick: [];
	/** Remove the current avatar. */
	remove: [];
}>();

const { t } = useI18n();
const uploadId = useId();
</script>

<template>
  <SettingsSection :hint="footer">
    <SettingsRow :label="label" :description="description" :for="uploadId">
      <div class="flex items-center gap-2">
        <Button
          v-if="src"
          variant="ghost"
          size="icon"
          class="size-8 rounded-full text-muted-foreground hover:text-destructive"
          :aria-label="removeLabel"
          :disabled="isDeleting || isUploading"
          @click="emit('remove')"
        >
          <Loader2 v-if="isDeleting" :size="15" class="animate-spin" />
          <Trash2 v-else :size="15" />
        </Button>
        <button
          :id="uploadId"
          type="button"
          :disabled="isUploading || isDeleting"
          :aria-label="t('common.uploadAvatar')"
          class="group relative flex size-8 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-60"
          @click="emit('pick')"
        >
          <EntityAvatar :name="name" :src="src" size="md" />
          <div
            class="absolute inset-0 flex items-center justify-center rounded-full bg-black/50"
            :class="isUploading ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'"
          >
            <Loader2 v-if="isUploading" :size="14" class="animate-spin text-white" />
            <Upload v-else :size="14" class="text-white" />
          </div>
        </button>
      </div>
    </SettingsRow>
  </SettingsSection>
</template>
