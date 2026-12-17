<script setup lang="ts">
import { HiddenContentPicker, LoadingState } from "#console/components/shared";
import type {
	HiddenContentPolicy,
	RasterPolicy,
	ReviewSettings,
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
	WatchedFolderSettings,
	SettingsPage,
} from "#console/components/pages/settings";
import { RASTER_POLICIES } from "#console/utils/raster";
import {
	sameHiddenPolicy,
	workspaceHiddenPolicy,
} from "#console/utils/hidden-content";
import {
	defaultRetentionForm,
	formToRetention,
	retentionValuesEqual,
	retentionToForm,
} from "#console/utils/retention";

definePageMeta({
	pageCategory: "header.category.settings",
});

const { t } = useI18n();
useHead({ title: () => t("settings.pages.data") });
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

type Section = "raster" | "retention" | "hiddenContent" | "review";

/**
 * Each section's values as the workspace's settings fill them in, with the
 * SDK's defaults for what's unset: raster "auto", retention "ephemeral" per
 * scope, hidden content all removed, one approval, the author may approve,
 * reviews optional, downloads not held.
 */
function sectionsOf(settings: WorkspaceSettings) {
	return {
		raster: settings.raster ?? ("auto" as RasterPolicy),
		retention: formToRetention(retentionToForm(settings.retention)),
		hiddenContent: workspaceHiddenPolicy(settings),
		review: {
			minApprovals: settings.review?.minApprovals ?? 1,
			authorCanApprove: settings.review?.authorCanApprove ?? true,
			required: settings.review?.required ?? false,
			gateDownloads: settings.review?.gateDownloads ?? false,
		} satisfies Required<ReviewSettings>,
	};
}
type Sections = ReturnType<typeof sectionsOf>;

function sameReview(a: Sections["review"], b: Sections["review"]): boolean {
	return (
		a.minApprovals === b.minApprovals &&
		a.authorCanApprove === b.authorCanApprove &&
		a.required === b.required &&
		a.gateDownloads === b.gateDownloads
	);
}

const raster = ref<RasterPolicy>("auto");
const retention = ref(defaultRetentionForm());
const hiddenContent = ref<HiddenContentPolicy>(sectionsOf({}).hiddenContent);
const review = ref<Sections["review"]>(sectionsOf({}).review);

const edited = computed<Sections>(() => ({
	raster: raster.value,
	retention: formToRetention(retention.value),
	hiddenContent: hiddenContent.value,
	review: { ...review.value },
}));
const saved = computed(
	() => currentWorkspace.value && sectionsOf(currentWorkspace.value.settings),
);
const changed = computed<Record<Section, boolean>>(() => {
	const was = saved.value;
	const now = edited.value;
	return {
		raster: !!was && now.raster !== was.raster,
		retention: !!was && !retentionValuesEqual(now.retention, was.retention),
		hiddenContent:
			!!was && !sameHiddenPolicy(now.hiddenContent, was.hiddenContent),
		review: !!was && !sameReview(now.review, was.review),
	};
});

// The form follows the workspace: on load, on a switch, and on a refetch,
// except for a section holding edits to the same workspace not saved yet.
watch(
	currentWorkspace,
	(workspace, previous) => {
		if (!workspace) return;
		const next = sectionsOf(workspace.settings);
		const prev =
			previous?.id === workspace.id ? sectionsOf(previous.settings) : null;
		const now = edited.value;
		if (!prev || prev.raster === now.raster) raster.value = next.raster;
		if (!prev || retentionValuesEqual(prev.retention, now.retention))
			retention.value = retentionToForm(workspace.settings.retention);
		if (!prev || sameHiddenPolicy(prev.hiddenContent, now.hiddenContent))
			hiddenContent.value = next.hiddenContent;
		if (!prev || sameReview(prev.review, now.review))
			review.value = { ...next.review };
	},
	{ immediate: true },
);

// Each section saves only its own values. `settings` on update replaces the
// whole object, so the rest go as saved, including what this page doesn't
// edit (e.g. the upload cap).
const saving = ref<Section | null>(null);
async function save(section: Section) {
	const workspace = currentWorkspace.value;
	if (!workspace) return;
	saving.value = section;
	try {
		await updateWorkspaceAsync({
			workspaceId: workspace.id,
			updates: {
				settings: { ...workspace.settings, [section]: edited.value[section] },
			},
		});
		toast.success(t("settings.workspace.messages.optionsSaved"));
	} catch (err) {
		toast.error(t("settings.workspace.errors.saveFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	} finally {
		saving.value = null;
	}
}
</script>

<template>
  <SettingsPage
    :title="t('settings.pages.data')"
    :description="t('settings.workspace.dataDescription')"
  >
    <LoadingState v-if="isPendingWorkspaces" />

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
              :disabled="isUpdating || !changed.raster"
              @click="save('raster')"
            >
              <Loader2 v-if="saving === 'raster'" :size="14" class="animate-spin" />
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
              :disabled="isUpdating || !changed.retention"
              @click="save('retention')"
            >
              <Loader2 v-if="saving === 'retention'" :size="14" class="animate-spin" />
              {{ t("common.save") }}
            </Button>
          </template>
          <div class="px-4 py-3.5 text-[13px]">
            <RetentionFields v-model:retention="retention" />
          </div>
        </SettingsSection>

        <!-- Hidden content: what becomes of each kind of it in a detection
             that doesn't choose for itself. -->
        <SettingsSection
          :title="t('settings.workspace.hiddenContent.title')"
          :description="t('settings.workspace.hiddenContent.description')"
          :hint="t('settings.workspace.hiddenContent.footer')"
        >
          <template #action>
            <Button
              size="sm"
              variant="outline"
              :disabled="isUpdating || !changed.hiddenContent"
              @click="save('hiddenContent')"
            >
              <Loader2 v-if="saving === 'hiddenContent'" :size="14" class="animate-spin" />
              {{ t("common.save") }}
            </Button>
          </template>
          <HiddenContentPicker v-model="hiddenContent" class="px-1.5 py-1" />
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
              :disabled="isUpdating || !changed.review"
              @click="save('review')"
            >
              <Loader2 v-if="saving === 'review'" :size="14" class="animate-spin" />
              {{ t("common.save") }}
            </Button>
          </template>
          <SettingsRow
            for="review-required"
            :label="t('settings.workspace.reviews.required.label')"
            :description="t('settings.workspace.reviews.required.description')"
          >
            <Switch id="review-required" v-model="review.required" />
          </SettingsRow>
          <SettingsRow
            for="min-approvals"
            :label="t('settings.workspace.reviews.minApprovals.label')"
            :description="t('settings.workspace.reviews.minApprovals.description')"
          >
            <Input
              id="min-approvals"
              v-model.number="review.minApprovals"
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
            <Switch id="author-can-approve" v-model="review.authorCanApprove" />
          </SettingsRow>
          <SettingsRow
            for="gate-downloads"
            :label="t('settings.workspace.reviews.gateDownloads.label')"
            :description="t('settings.workspace.reviews.gateDownloads.description')"
          >
            <Switch id="gate-downloads" v-model="review.gateDownloads" />
          </SettingsRow>
        </SettingsSection>

        <!-- Watched folder (desktop only): auto-upload files from a local folder
             into this workspace. -->
        <WatchedFolderSettings
          v-if="isDesktop"
          :workspace-id="currentWorkspaceId ?? ''"
        />
      </div>
    </template>
  </SettingsPage>
</template>
