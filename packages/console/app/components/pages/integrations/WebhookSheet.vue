<script setup lang="ts">
import type { WorkspaceWebhook } from "@nvisy/sdk/datatypes";
import type { WebhookFormPayload } from "#console/composables/integrations/useWebhookForm";
import { Webhook as WebhookIcon, Loader2, Plus, X } from "@lucide/vue";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import { Button } from "#console/components/ui/button";
import { Checkbox } from "#console/components/ui/checkbox";
import { EnabledSwitch, SidePanel } from "#console/components/shared";
import { SheetTrigger } from "#console/components/ui/sheet";

const { t } = useI18n();

const open = defineModel<boolean>("open", { default: false });

const props = withDefaults(
	defineProps<{
		/** "create" shows the trigger button; "edit" populates from `webhook`. */
		mode: "create" | "edit";
		webhook?: WorkspaceWebhook | null;
		isLoading?: boolean;
	}>(),
	{ webhook: null, isLoading: false },
);

const emit = defineEmits<{
	submit: [data: WebhookFormPayload];
}>();

const {
	name,
	url,
	active,
	events,
	headers,
	urlError,
	addHeader,
	removeHeader,
	validateUrl,
	isFormValid,
	reset,
	populate,
	payload,
} = useWebhookForm();

/** i18n keys live under the mode-specific dialog namespace. */
const keys = computed(() => {
	const ns =
		props.mode === "create"
			? "connections.dialogs.createWebhook"
			: "connections.dialogs.editWebhook";
	return {
		title: `${ns}.title`,
		description: `${ns}.description`,
		cancel: `${ns}.cancel`,
		save: `${ns}.save`,
	};
});

/** Edit mode repopulates whenever the sheet opens with a webhook. */
watch(
	[() => props.webhook, open],
	([webhook, isOpen]) => {
		if (props.mode === "edit" && isOpen && webhook) populate(webhook);
	},
	{ immediate: true },
);

function handleOpenChange(value: boolean) {
	if (!value) reset();
	open.value = value;
}

function submit() {
	if (!isFormValid.value) return;
	if (props.mode === "edit" && !props.webhook) return;
	emit("submit", payload());
}

function cancel() {
	reset();
	open.value = false;
}

/** Unique checkbox ids per mode so create/edit can coexist in one tree. */
const eventId = (event: string) => `${props.mode}-${event}`;
</script>

<template>
  <SidePanel
    :open="open"
    :title="t(keys.title)"
    :description="t(keys.description)"
    @update:open="handleOpenChange"
  >
    <template v-if="mode === 'create'" #trigger>
      <SheetTrigger as-child>
        <Button size="sm">
          <WebhookIcon :size="14" />
          {{ t("connections.actions.createWebhook") }}
        </Button>
      </SheetTrigger>
    </template>

    <div class="space-y-5">
      <div class="space-y-1.5">
        <Label for="webhook-name" required>
          {{ t("connections.forms.webhook.nameLabel") }}
        </Label>
        <Input
          id="webhook-name"
          v-model="name"
          :placeholder="t('connections.forms.webhook.namePlaceholder')"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="webhook-url" required>
          {{ t("connections.forms.webhook.urlLabel") }}
        </Label>
        <Input
          id="webhook-url"
          v-model="url"
          type="url"
          class="font-mono text-[13px]"
          :placeholder="t('connections.forms.webhook.urlPlaceholder')"
          @blur="validateUrl(t)"
        />
        <p v-if="urlError" class="text-xs text-destructive">{{ urlError }}</p>
      </div>

      <!-- Events to deliver. -->
      <fieldset class="space-y-1.5">
        <legend class="mb-1.5 text-[13px] font-medium">
          {{ t("connections.forms.webhook.eventsLabel") }}
        </legend>
        <div class="grid grid-cols-2 gap-x-3 gap-y-2">
          <div
            v-for="event in WEBHOOK_EVENTS"
            :key="event"
            class="flex items-center gap-2"
          >
            <Checkbox :id="eventId(event)" v-model="events[event]" />
            <Label
              :for="eventId(event)"
              class="cursor-pointer font-mono text-xs font-normal"
            >
              {{ event }}
            </Label>
          </div>
        </div>
      </fieldset>

      <!-- Custom headers: key/value rows, added on demand. -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <Label>{{ t("connections.forms.webhook.headersLabel") }}</Label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-7 text-muted-foreground"
            @click="addHeader"
          >
            <Plus :size="14" />
            {{ t("connections.forms.webhook.addHeader") }}
          </Button>
        </div>
        <div v-if="headers.length > 0" class="space-y-2">
          <div
            v-for="(header, index) in headers"
            :key="header.id"
            class="flex items-center gap-2"
          >
            <Input
              v-model="header.key"
              :placeholder="t('connections.forms.webhook.headerKeyPlaceholder')"
              class="flex-1 font-mono text-[13px]"
            />
            <Input
              v-model="header.value"
              :placeholder="t('connections.forms.webhook.headerValuePlaceholder')"
              class="flex-1 font-mono text-[13px]"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="size-8 shrink-0 text-muted-foreground"
              :aria-label="t('common.remove')"
              @click="removeHeader(index)"
            >
              <X :size="14" />
            </Button>
          </div>
        </div>
        <p v-else class="text-xs text-muted-foreground">
          {{ t("connections.forms.webhook.noHeaders") }}
        </p>
      </div>
    </div>

    <template #footer>
      <EnabledSwitch v-model="active" />
      <Button variant="ghost" size="sm" class="ml-auto" @click="cancel">
        {{ t(keys.cancel) }}
      </Button>
      <Button size="sm" :disabled="!isFormValid || isLoading" @click="submit">
        <Loader2 v-if="isLoading" :size="14" class="animate-spin" />
        {{ t(keys.save) }}
      </Button>
    </template>
  </SidePanel>
</template>
