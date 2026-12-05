<script setup lang="ts">
import type { NotificationEvent } from "@nvisy/sdk/datatypes";
import { Loader2 } from "@lucide/vue";
import { toast } from "vue-sonner";
import { Button } from "#console/components/ui/button";
import {
	SettingsRow,
	SettingsSection,
	SettingsPage,
} from "#console/components/pages/settings";
import { Switch } from "#console/components/ui/switch";
import { Checkbox } from "#console/components/ui/checkbox";

useHead({ title: "Notifications" });

// Native desktop notifications: a device-scoped channel, desktop-only. The Tauri
// store access is behind useNativeNotifications, so this page imports no Tauri.
const { isDesktop } = usePlatform();
const { notifications: nativeBridge } = useNativeNotifications();
const nativeEnabled = ref(true);
// True while a set request is in flight; disables the switch so rapid toggles
// can't fire overlapping invokes (Tauri gives no ordering guarantee, so the last
// to *complete* — not the last clicked — would otherwise win).
const nativePending = ref(false);

onMounted(async () => {
	const get = nativeBridge.value.getEnabled;
	if (get) {
		try {
			nativeEnabled.value = await get();
		} catch {
			// Leave the default (on); toggling still works.
		}
	}
});

async function toggleNative(enabled: boolean) {
	const set = nativeBridge.value.setEnabled;
	if (!set || nativePending.value) return;
	const previous = nativeEnabled.value;
	nativeEnabled.value = enabled;
	nativePending.value = true;
	try {
		await set(enabled);
	} catch (err) {
		nativeEnabled.value = previous; // revert on failure
		toast.error(t("settings.notifications.errors.saveFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	} finally {
		nativePending.value = false;
	}
}

definePageMeta({
	pageCategory: "header.category.settings",
});

const { t } = useI18n();
const { currentWorkspaceIsLocal: localWorkspace } = useWorkspaces();
// The in-app channel's name: desktop notifications locally, the inbox on web.
const appChannelLabel = computed(() =>
	localWorkspace.value
		? t("settings.notifications.channels.desktop.label")
		: t("settings.notifications.events.headers.web"),
);

// Composable (seam-routed: server settings for a server workspace, on-device
// prefs for a local one — the page is identical for both).
const { settings, isPending, updateSettingsAsync, isUpdating } =
	useNotificationSettings();

// Local form state
const notifyViaEmail = ref(false);
const appEvents = ref<NotificationEvent[]>([]);
const emailEvents = ref<NotificationEvent[]>([]);

// Auto-save when email toggle changes
async function toggleEmailNotifications(value: boolean) {
	notifyViaEmail.value = value;
	try {
		await updateSettingsAsync({
			notifyViaEmail: value,
		});
		toast.success(t("settings.notifications.messages.saved"));
	} catch (err) {
		// Revert on error
		notifyViaEmail.value = !value;
		toast.error(t("settings.notifications.errors.saveFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	}
}

// A single toggleable notification event within a category.
interface NotificationEventRow {
	event: NotificationEvent;
	name: string;
	description: string;
}

// A labelled group of notification events.
interface NotificationCategory {
	id: string;
	name: string;
	events: NotificationEventRow[];
}

// Notification categories, grouping the backend's NotificationEvent values.
// The event ids carry dots (e.g. "connection.sync.completed"), so the i18n
// leaf keys use dot-free camelCase (syncCompleted, runAnalyzed, ...) to avoid
// vue-i18n treating the dot as a path separator.
const categories = computed<NotificationCategory[]>(() => [
	{
		id: "members",
		name: t("settings.notifications.categories.members.name"),
		events: [
			{
				event: "member.joined",
				name: t("settings.notifications.categories.members.joined.name"),
				description: t(
					"settings.notifications.categories.members.joined.description",
				),
			},
		],
	},
	{
		id: "reviews",
		name: t("settings.notifications.categories.reviews.name"),
		events: [
			{
				event: "review.assigned",
				name: t("settings.notifications.categories.reviews.assigned.name"),
				description: t(
					"settings.notifications.categories.reviews.assigned.description",
				),
			},
			{
				event: "comment.mentioned",
				name: t("settings.notifications.categories.reviews.mentioned.name"),
				description: t(
					"settings.notifications.categories.reviews.mentioned.description",
				),
			},
		],
	},
	{
		id: "connections",
		name: t("settings.notifications.categories.connections.name"),
		events: [
			{
				event: "connection.sync.completed",
				name: t(
					"settings.notifications.categories.connections.syncCompleted.name",
				),
				description: t(
					"settings.notifications.categories.connections.syncCompleted.description",
				),
			},
			{
				event: "connection.sync.failed",
				name: t(
					"settings.notifications.categories.connections.syncFailed.name",
				),
				description: t(
					"settings.notifications.categories.connections.syncFailed.description",
				),
			},
		],
	},
	{
		id: "detections",
		name: t("settings.notifications.categories.detections.name"),
		events: [
			{
				event: "detection.completed",
				name: t(
					"settings.notifications.categories.detections.detectionCompleted.name",
				),
				description: t(
					"settings.notifications.categories.detections.detectionCompleted.description",
				),
			},
			{
				event: "detection.failed",
				name: t(
					"settings.notifications.categories.detections.detectionFailed.name",
				),
				description: t(
					"settings.notifications.categories.detections.detectionFailed.description",
				),
			},
			{
				event: "redaction.created",
				name: t(
					"settings.notifications.categories.detections.redactionCreated.name",
				),
				description: t(
					"settings.notifications.categories.detections.redactionCreated.description",
				),
			},
		],
	},
]);

// A local workspace only has the detection events (detection/redaction run in
// the studio); it has no member/review/connection events. So locally the list
// shows just that category — "exactly as the server," minus what's not local.
const visibleCategories = computed(() =>
	localWorkspace.value
		? categories.value.filter((c) => c.id === "detections")
		: categories.value,
);

// Order-independent equality for two event lists.
function sameEvents(a: NotificationEvent[], b: NotificationEvent[]) {
	if (a.length !== b.length) return false;
	const set = new Set(a);
	return b.every((event) => set.has(event));
}

// Dirty when either channel's selection diverges from the saved settings
// (the email channel's own on/off toggle is auto-saved separately).
const hasEventChanges = computed(() => {
	if (!settings.value) return false;
	return (
		!sameEvents(appEvents.value, settings.value.notificationEventsApp) ||
		!sameEvents(emailEvents.value, settings.value.notificationEventsEmail)
	);
});

// Initialize the form from settings data. `settings` refetches whenever the
// email toggle auto-saves (updateSettingsAsync invalidates the query), so only
// adopt the server's event lists when the local selection has no unsaved edits
// — otherwise a channel toggle would silently discard in-progress checkboxes.
watch(
	settings,
	(s) => {
		if (!s) return;
		notifyViaEmail.value = s.notifyViaEmail;
		if (!hasEventChanges.value) {
			appEvents.value = [...s.notificationEventsApp];
			emailEvents.value = [...s.notificationEventsEmail];
		}
	},
	{ immediate: true },
);

// Add or remove an event from one channel's selection.
function toggleEvent(
	channel: "app" | "email",
	event: NotificationEvent,
	value: boolean,
) {
	const target = channel === "app" ? appEvents : emailEvents;
	if (value) {
		if (!target.value.includes(event)) target.value = [...target.value, event];
	} else {
		target.value = target.value.filter((e) => e !== event);
	}
}

// Save event settings
async function saveEventSettings() {
	try {
		await updateSettingsAsync({
			notificationEventsApp: appEvents.value,
			notificationEventsEmail: emailEvents.value,
		});
		toast.success(t("settings.notifications.messages.saved"));
	} catch (err) {
		toast.error(t("settings.notifications.errors.saveFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	}
}
</script>

<template>
  <SettingsPage
    :title="t('header.tabs.settings.notifications')"
    :description="t('settings.notifications.pageDescription')"
  >

    <div class="flex flex-col gap-9">
      <!-- Native desktop notifications: a device-scoped channel that needs no
           server, so it sits outside the server-settings gate below and works
           for a local workspace too. Desktop-only. -->
      <SettingsSection
        v-if="isDesktop"
        :title="t('settings.notifications.channels.desktop.label')"
      >
        <SettingsRow
          for="notify-desktop"
          :label="t('settings.notifications.channels.desktop.toggle')"
          :description="t('settings.notifications.channels.desktop.description')"
        >
          <Switch
            id="notify-desktop"
            :model-value="nativeEnabled"
            :disabled="nativePending"
            @update:model-value="toggleNative"
          />
        </SettingsRow>
      </SettingsSection>

      <div v-if="isPending" class="flex items-center justify-center py-12">
        <Loader2 :size="24" class="animate-spin text-muted-foreground" />
      </div>

      <template v-else-if="settings">
        <!-- Channels (server-backed: web + email), hidden for a local
             workspace, whose only channel is the native one above. -->
        <SettingsSection
          v-if="!localWorkspace"
          :title="t('settings.notifications.channels.title')"
          :description="t('settings.notifications.channels.description')"
          :hint="t('settings.notifications.channels.footer')"
        >
          <SettingsRow
            for="notify-web"
            :label="t('settings.notifications.channels.web.label')"
            :description="t('settings.notifications.channels.web.description')"
          >
            <Switch id="notify-web" :model-value="true" disabled />
          </SettingsRow>
          <SettingsRow
            for="notify-email"
            :label="t('settings.notifications.channels.email.label')"
            :description="t('settings.notifications.channels.email.description')"
          >
            <Switch
              id="notify-email"
              :model-value="notifyViaEmail"
              :disabled="isUpdating"
              @update:model-value="toggleEmailNotifications"
            />
          </SettingsRow>
        </SettingsSection>

        <!-- Events: which events notify on which channel. A local workspace
             has only the native channel, so one Desktop column; the server
             shows Web and Email. -->
        <SettingsSection
          :title="t('settings.notifications.events.title')"
          :description="t('settings.notifications.events.description')"
          :hint="t('settings.notifications.events.footer')"
        >
          <template #action>
            <Button
              size="sm"
              variant="outline"
              :disabled="isUpdating || !hasEventChanges"
              @click="saveEventSettings"
            >
              <Loader2 v-if="isUpdating" :size="14" class="animate-spin" />
              {{ t("common.save") }}
            </Button>
          </template>
          <div v-for="category in visibleCategories" :key="category.id">
            <div
              class="flex h-9 items-center gap-4 bg-muted/40 px-4 text-[13px]"
            >
              <h3 class="flex-1 font-medium text-foreground">
                {{ category.name }}
              </h3>
              <span class="w-14 text-center text-xs text-muted-foreground">
                {{ appChannelLabel }}
              </span>
              <span
                v-if="!localWorkspace"
                class="w-14 text-center text-xs text-muted-foreground"
              >
                {{ t("settings.notifications.events.headers.email") }}
              </span>
            </div>
            <div
              v-for="item in category.events"
              :key="item.event"
              class="flex items-center gap-4 border-t border-border/60 px-4 py-3 text-[13px]"
            >
              <div class="min-w-0 flex-1">
                <p class="text-foreground">{{ item.name }}</p>
                <p class="mt-0.5 text-xs text-muted-foreground">
                  {{ item.description }}
                </p>
              </div>
              <div class="flex w-14 justify-center">
                <Checkbox
                  :model-value="appEvents.includes(item.event)"
                  :aria-label="`${item.name}: ${appChannelLabel}`"
                  @update:model-value="
                    (value: boolean | 'indeterminate') =>
                      toggleEvent('app', item.event, value === true)
                  "
                />
              </div>
              <div v-if="!localWorkspace" class="flex w-14 justify-center">
                <Checkbox
                  :model-value="emailEvents.includes(item.event)"
                  :disabled="!notifyViaEmail"
                  :aria-label="`${item.name}: ${t('settings.notifications.events.headers.email')}`"
                  @update:model-value="
                    (value: boolean | 'indeterminate') =>
                      toggleEvent('email', item.event, value === true)
                  "
                />
              </div>
            </div>
          </div>
        </SettingsSection>
      </template>

      <div v-else class="flex items-center justify-center py-12">
        <p class="text-sm text-muted-foreground">
          {{ t("settings.notifications.noSettings") }}
        </p>
      </div>
    </div>
  </SettingsPage>
</template>
