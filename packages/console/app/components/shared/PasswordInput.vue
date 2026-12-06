<script setup lang="ts">
import { Eye, EyeOff } from "@lucide/vue";
import { Input } from "#console/components/ui/input";

/**
 * A password input with a show/hide toggle. `class` sizes the field's box;
 * every other attribute (id, name, autocomplete, required, …) goes to the input
 * itself, so a `<Label for>` and password managers find it.
 */
defineOptions({ inheritAttrs: false });

defineProps<{
	/** Classes for the input, e.g. its height. */
	inputClass?: string;
}>();

const { t } = useI18n();
const model = defineModel<string>({ required: true });
const visible = ref(false);

const attrs = useAttrs();
const inputAttrs = computed(() => {
	const { class: _box, ...rest } = attrs;
	return rest;
});
</script>

<template>
  <div class="relative" :class="attrs.class">
    <Input
      v-bind="inputAttrs"
      v-model="model"
      :type="visible ? 'text' : 'password'"
      class="pr-10"
      :class="inputClass"
    />
    <button
      type="button"
      class="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
      :aria-label="visible ? t('common.hidePassword') : t('common.showPassword')"
      :aria-pressed="visible"
      @click="visible = !visible"
    >
      <EyeOff v-if="visible" :size="16" />
      <Eye v-else :size="16" />
    </button>
  </div>
</template>
