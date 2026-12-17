<script setup lang="ts">
import AddEntityHint from "./AddEntityHint.vue";
import AddEntityPopover from "./AddEntityPopover.vue";

/**
 * What a text preview shows for the add-a-finding flow (see `useAddEntity`):
 * the add card beside a pending selection, or the hint beside a selection made
 * before adding is open.
 */
defineProps<{
	/** The pending selection's rect, or null with nothing pending. */
	rect: DOMRect | null;
	/** The rect a hint anchors to, or null with no hint. */
	hintRect: DOMRect | null;
}>();
const label = defineModel<string>("label", { default: "" });
const emit = defineEmits<{ confirm: []; cancel: []; dismissHint: [] }>();
const { t } = useI18n();
</script>

<template>
  <AddEntityPopover
    v-model:label="label"
    :rect="rect"
    @confirm="emit('confirm')"
    @cancel="emit('cancel')"
  />
  <AddEntityHint
    :rect="hintRect"
    :message="t('studio.preview.addNeedsDetection')"
    @dismiss="emit('dismissHint')"
  />
</template>
