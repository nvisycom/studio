<script setup lang="ts">
import type { CredentialField } from "#console/utils/connections";
import {
	credentialValue,
	visibleCredentialFields,
} from "#console/utils/connections";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import { Textarea } from "#console/components/ui/textarea";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";

const { t } = useI18n();

const props = defineProps<{
	fields: CredentialField[];
	/** i18n prefix for field labels; `<prefix>.<labelKey>` is resolved. */
	labelPrefix: string;
}>();

/** Credential values keyed by field key, bound via v-model. */
const credentials = defineModel<Record<string, string>>({ required: true });

// Only the fields the current choices call for (e.g. the secret matching the
// picked auth method). Multiline credentials (e.g. a JSON key blob) span the
// full width; the rest flow through a two-column grid.
const visible = computed(() =>
	visibleCredentialFields(props.fields, credentials.value),
);
const gridFields = computed(() => visible.value.filter((f) => !f.multiline));
const fullFields = computed(() => visible.value.filter((f) => f.multiline));

const label = (key: string) => t(`${props.labelPrefix}.${key}`);

function setValue(field: CredentialField, value: unknown) {
	credentials.value = { ...credentials.value, [field.key]: String(value) };
}
</script>

<template>
  <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
    <div v-for="field in gridFields" :key="field.key" class="space-y-1.5">
      <Label class="text-sm font-normal" :required="field.required">
        {{ label(field.labelKey) }}
      </Label>
      <Select
        v-if="field.options"
        :model-value="credentialValue(field, credentials)"
        @update:model-value="setValue(field, $event)"
      >
        <SelectTrigger class="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem
            v-for="option in field.options"
            :key="option.value"
            :value="option.value"
          >
            {{ label(option.labelKey) }}
          </SelectItem>
        </SelectContent>
      </Select>
      <Input
        v-else
        v-model="credentials[field.key]"
        :type="field.secret ? 'password' : 'text'"
      />
    </div>
  </div>
  <div v-for="field in fullFields" :key="field.key" class="space-y-1.5">
    <Label class="text-sm font-normal" :required="field.required">
      {{ label(field.labelKey) }}
    </Label>
    <Textarea
      v-model="credentials[field.key]"
      rows="4"
      class="font-mono text-xs"
    />
  </div>
</template>
