<script setup lang="ts">
import { Label } from "#console/components/ui/label";
import { Input } from "#console/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";
import {
	RETENTION_MODES,
	RETENTION_TARGETS,
	type RetentionForm,
} from "#console/utils/retention";

/**
 * The per-scope retention rows (audit logs / original / redacted documents),
 * shared by the create-workspace sheet and the workspace-settings Data page.
 * Owns only the rows; each parent supplies its own surrounding layout. Each
 * row's name labels its mode.
 */
const { t } = useI18n();
const idPrefix = useId();

const retention = defineModel<RetentionForm>("retention", { required: true });
</script>

<template>
  <div class="space-y-2.5">
    <div
      v-for="target in RETENTION_TARGETS"
      :key="target"
      class="flex items-center justify-between gap-3"
    >
      <Label :for="`${idPrefix}-${target}`">
        {{ t(`settings.workspace.options.retention.targets.${target}`) }}
      </Label>
      <div class="flex items-center gap-2">
        <Input
          v-if="retention[target].mode === 'persistent'"
          v-model.number="retention[target].days"
          type="number"
          min="1"
          class="w-16 text-right"
          :aria-label="
            t('settings.workspace.options.retention.daysFor', {
              target: t(`settings.workspace.options.retention.targets.${target}`),
            })
          "
        />
        <Select v-model="retention[target].mode">
          <SelectTrigger :id="`${idPrefix}-${target}`" class="w-44 shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="m in RETENTION_MODES" :key="m" :value="m">
              {{ t(`settings.workspace.options.retention.modes.${m}`) }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  </div>
</template>
