<script setup lang="ts">
import type {
	RasterPolicy,
	Retention,
	WorkspaceSettings,
} from "@nvisy/sdk/datatypes";
import { Loader2 } from "@lucide/vue";
import { toast } from "vue-sonner";
import { Button } from "#console/components/ui/button";
import { Input } from "#console/components/ui/input";
import { Switch } from "#console/components/ui/switch";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";
import {
	RetentionFields,
	SettingsRow,
	SettingsSection,
	WatchedFolderCard,
	SettingsPage,
} from "#console/components/pages/settings";
import { RASTER_POLICIES } from "#console/utils/raster";
import {
	RETENTION_TARGETS,
	defaultRetentionForm,
	formToRetention,
	retentionEquals,
	retentionToForm,
} from "#console/utils/retention";

useHead({ title: "Workspace Data" });

definePageMeta({
	pageCategory: "header.category.settings",
});

const { t } = useI18n();
// The watched-folder card is a desktop-only, device-scoped ingestion setting.
const { isDesktop } = usePlatform();

const {
	currentWorkspace,
	currentWorkspaceId,
	currentWorkspaceIsLocal,
	isPending: isPendingWorkspaces,
	updateWorkspaceAsync,
	isUpdating,
} = useWorkspaces();

const raster = ref<RasterPolicy>("auto");

// Retention state (shared model in utils/retention).
const retention = ref(defaultRetentionForm());

// Review approval policy: how many distinct reviewers must approve before a
// review reaches `approved`, whether the author may cast one of them, whether
// every redaction needs an approved review, and whether a redacted file waits
// for one before it can be downloaded.
const minApprovals = ref(1);
const authorCanApprove = ref(true);
const reviewRequired = ref(false);
const gateDownloads = ref(false);

// Whether the form has been populated from a loaded workspace (change detection
// stays off until then).
const formInitialized = ref(false);

// Initialize the form from workspace data whenever the loaded workspace changes
// (first load or a workspace switch). A single watcher keyed on the workspace
// avoids a reset-then-init race: two separate watchers (on the workspace and its
// slug) both fire on a route change, and pre-flush order would let the reset run
// after the init and blank the just-filled form.
watch(
	() => currentWorkspace.value,
	(workspace) => {
		if (!workspace) return;
		// `raster` and `retention` are optional in the SDK; fall back to the
		// SDK's own defaults (raster "auto"; retention "forever" per scope).
		raster.value = workspace.settings.raster ?? "auto";
		retention.value = retentionToForm(workspace.settings.retention);
		// Review settings are optional in the SDK; fall back to the defaults (one
		// approval required; the author may approve; reviews optional; downloads
		// not held).
		minApprovals.value = workspace.settings.review?.minApprovals ?? 1;
		authorCanApprove.value =
			workspace.settings.review?.authorCanApprove ?? true;
		reviewRequired.value = workspace.settings.review?.required ?? false;
		gateDownloads.value = workspace.settings.review?.gateDownloads ?? false;
		formInitialized.value = true;
	},
	{ immediate: true },
);

// The full WorkspaceSettings the form currently represents, used both for change
// detection and for the save payload. `settings` on update is a *replacement*,
// so carry through fields this form doesn't edit (e.g. the upload cap) rather
// than dropping them.
const editedSettings = computed<WorkspaceSettings>(() => ({
	...currentWorkspace.value?.settings,
	raster: raster.value,
	retention: formToRetention(retention.value),
	review: {
		minApprovals: minApprovals.value,
		authorCanApprove: authorCanApprove.value,
		required: reviewRequired.value,
		gateDownloads: gateDownloads.value,
	},
}));

// The Options card (raster policy) and the Retention card each enable their own
// Save when their fields changed; both save the whole settings object.
const hasOptionsChanges = computed(() => {
	const ws = currentWorkspace.value;
	if (!ws || !formInitialized.value) return false;
	// `raster` is optional in the SDK and defaults to "auto"; normalize the saved
	// value the same way the form does, so an absent value isn't seen as a change
	// against the form's "auto" default.
	return editedSettings.value.raster !== (ws.settings.raster ?? "auto");
});
const hasRetentionChanges = computed(() => {
	const ws = currentWorkspace.value;
	if (!ws || !formInitialized.value) return false;
	// Compare the form's retention against the saved value, normalizing both the
	// same way so missing (SDK-defaulted) scopes compare against "forever".
	const edited = formToRetention(retention.value);
	const saved = formToRetention(retentionToForm(ws.settings.retention));
	return RETENTION_TARGETS.some(
		(target) => !retentionEquals(edited[target], saved[target]),
	);
});
const hasReviewChanges = computed(() => {
	const ws = currentWorkspace.value;
	if (!ws || !formInitialized.value) return false;
	// Normalize the saved values against the same defaults the form fell back to.
	return (
		minApprovals.value !== (ws.settings.review?.minApprovals ?? 1) ||
		authorCanApprove.value !== (ws.settings.review?.authorCanApprove ?? true) ||
		reviewRequired.value !== (ws.settings.review?.required ?? false) ||
		gateDownloads.value !== (ws.settings.review?.gateDownloads ?? false)
	);
});

async function saveWorkspaceSettings() {
	const workspace = currentWorkspace.value;
	if (!workspace) return;

	try {
		await updateWorkspaceAsync({
			workspaceId: workspace.id,
			updates: { settings: editedSettings.value },
		});
		toast.success(t("settings.workspace.messages.optionsSaved"));
	} catch (err) {
		toast.error(t("settings.workspace.errors.saveFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	}
}
</script>

<template>
  <SettingsPage
    :title="t('header.tabs.settings.data')"
    :description="t('settings.workspace.dataDescription')"
  >
    <div
      v-if="isPendingWorkspaces"
      class="flex items-center justify-center py-12"
    >
      <Loader2 :size="24" class="animate-spin text-muted-foreground" />
    </div>

    <template v-else-if="currentWorkspace">

      <div class="flex flex-col gap-9">
        <!-- Processing: the raster (OCR) policy. -->
        <SettingsSection
          :title="t('settings.workspace.options.title')"
          :hint="t('settings.workspace.options.footer')"
        >
          <template #action>
            <Button
              size="sm"
              variant="outline"
              :disabled="isUpdating || !hasOptionsChanges"
              @click="saveWorkspaceSettings"
            >
              <Loader2 v-if="isUpdating" :size="14" class="animate-spin" />
              {{ t("common.save") }}
            </Button>
          </template>
          <SettingsRow
            :label="t('settings.workspace.options.raster.label')"
            :description="t('settings.workspace.options.raster.description')"
          >
            <Select v-model="raster">
              <SelectTrigger class="h-8 w-40 text-[13px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="p in RASTER_POLICIES" :key="p" :value="p">
                  {{ t(`settings.workspace.options.raster.policies.${p}`) }}
                </SelectItem>
              </SelectContent>
            </Select>
          </SettingsRow>
        </SettingsSection>

        <!-- Retention: how long each kind of data is kept. -->
        <SettingsSection
          :title="t('settings.workspace.options.retention.label')"
          :description="t('settings.workspace.options.retention.description')"
          :hint="t('settings.workspace.options.retention.footer')"
        >
          <template #action>
            <Button
              size="sm"
              variant="outline"
              :disabled="isUpdating || !hasRetentionChanges"
              @click="saveWorkspaceSettings"
            >
              <Loader2 v-if="isUpdating" :size="14" class="animate-spin" />
              {{ t("common.save") }}
            </Button>
          </template>
          <div class="px-4 py-3.5 text-[13px]">
            <RetentionFields v-model:retention="retention" />
          </div>
        </SettingsSection>

        <!-- Reviews: the approval policy for document reviews. They run on the
             server, so a local workspace has none to configure. -->
        <SettingsSection
          v-if="!currentWorkspaceIsLocal"
          :title="t('settings.workspace.reviews.title')"
          :description="t('settings.workspace.reviews.description')"
          :hint="t('settings.workspace.reviews.footer')"
        >
          <template #action>
            <Button
              size="sm"
              variant="outline"
              :disabled="isUpdating || !hasReviewChanges"
              @click="saveWorkspaceSettings"
            >
              <Loader2 v-if="isUpdating" :size="14" class="animate-spin" />
              {{ t("common.save") }}
            </Button>
          </template>
          <SettingsRow
            for="review-required"
            :label="t('settings.workspace.reviews.required.label')"
            :description="t('settings.workspace.reviews.required.description')"
          >
            <Switch id="review-required" v-model="reviewRequired" />
          </SettingsRow>
          <SettingsRow
            for="min-approvals"
            :label="t('settings.workspace.reviews.minApprovals.label')"
            :description="t('settings.workspace.reviews.minApprovals.description')"
          >
            <Input
              id="min-approvals"
              v-model.number="minApprovals"
              type="number"
              min="1"
              max="100"
              class="h-8 w-16 text-right text-[13px]"
            />
          </SettingsRow>
          <SettingsRow
            for="author-can-approve"
            :label="t('settings.workspace.reviews.authorCanApprove.label')"
            :description="t('settings.workspace.reviews.authorCanApprove.description')"
          >
            <Switch id="author-can-approve" v-model="authorCanApprove" />
          </SettingsRow>
          <SettingsRow
            for="gate-downloads"
            :label="t('settings.workspace.reviews.gateDownloads.label')"
            :description="t('settings.workspace.reviews.gateDownloads.description')"
          >
            <Switch id="gate-downloads" v-model="gateDownloads" />
          </SettingsRow>
        </SettingsSection>

        <!-- Watched folder (desktop only): auto-upload files from a local folder
             into this workspace. -->
        <WatchedFolderCard
          v-if="isDesktop"
          :workspace-id="currentWorkspaceId ?? ''"
        />
      </div>
    </template>
  </SettingsPage>
</template>
