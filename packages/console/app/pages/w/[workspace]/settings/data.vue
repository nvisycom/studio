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
import { Label } from "#console/components/ui/label";
import { Switch } from "#console/components/ui/switch";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "#console/components/ui/card";
import {
	RetentionFields,
	WatchedFolderCard,
} from "#console/components/pages/settings";
import { RASTER_POLICIES } from "#console/utils/raster";
import {
	RETENTION_TARGETS,
	defaultRetentionForm,
	formToRetention,
	retentionEquals,
	retentionToForm,
} from "#console/utils/retention";
import { HeaderSocket, SectionTabs } from "#console/components/layout/header";

useHead({ title: "Workspace Data" });

definePageMeta({
	pageCategory: "header.category.settings",
	hideCategory: true,
});

const { t } = useI18n();
const sectionTabs = useSectionTabs();
// The watched-folder card is a desktop-only, device-scoped ingestion setting.
const { isDesktop } = usePlatform();

const {
	currentWorkspace,
	currentWorkspaceId,
	currentWorkspaceIsLocal,
	isLoading: isLoadingWorkspaces,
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
  <div class="flex flex-1 flex-col gap-4 p-4 pt-4 pb-6">
    <div class="max-w-3xl mx-auto w-full">
      <!-- Section tabs in the app-header socket. -->
      <HeaderSocket>
        <SectionTabs :tabs="sectionTabs.settings.value" />
      </HeaderSocket>

      <!-- Loading State -->
      <div
        v-if="isLoadingWorkspaces"
        class="flex items-center justify-center py-12"
      >
        <Loader2 :size="24" class="animate-spin text-muted-foreground" />
      </div>

      <div v-else-if="currentWorkspace" class="space-y-6">
        <!-- Workspace Options Card -->
        <Card class="py-0 pt-6 rounded-xl border-border/50">
          <CardHeader class="pb-4">
            <CardTitle
              class="text-xs font-medium tracking-wide uppercase text-muted-foreground"
              >{{ t("settings.workspace.options.title") }}</CardTitle
            >
            <CardDescription class="text-sm">{{
              t("settings.workspace.options.description")
            }}</CardDescription>
          </CardHeader>
          <CardContent class="space-y-6">
            <!-- Raster policy -->
            <div class="flex items-center justify-between gap-4">
              <div class="space-y-0.5">
                <Label>{{
                  t("settings.workspace.options.raster.label")
                }}</Label>
                <p class="text-xs text-muted-foreground">
                  {{ t("settings.workspace.options.raster.description") }}
                </p>
              </div>
              <Select v-model="raster">
                <SelectTrigger class="h-9 w-[160px] shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="p in RASTER_POLICIES" :key="p" :value="p">
                    {{ t(`settings.workspace.options.raster.policies.${p}`) }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
          <CardFooter
            class="border-t border-border/50 pb-6 bg-muted/30 rounded-b-xl flex items-center justify-between"
          >
            <p class="text-xs text-muted-foreground">
              {{ t("settings.workspace.options.footer") }}
            </p>
            <Button
              size="sm"
              @click="saveWorkspaceSettings"
              :disabled="isUpdating || !hasOptionsChanges"
            >
              <Loader2 v-if="isUpdating" :size="16" class="mr-2 animate-spin" />
              {{ t("common.save") }}
            </Button>
          </CardFooter>
        </Card>

        <!-- Retention Card -->
        <Card class="py-0 pt-6 rounded-xl border-border/50">
          <CardHeader class="pb-4">
            <CardTitle
              class="text-xs font-medium tracking-wide uppercase text-muted-foreground"
              >{{ t("settings.workspace.options.retention.label") }}</CardTitle
            >
            <CardDescription class="text-sm">{{
              t("settings.workspace.options.retention.description")
            }}</CardDescription>
          </CardHeader>
          <CardContent>
            <RetentionFields v-model:retention="retention" />
          </CardContent>
          <CardFooter
            class="border-t border-border/50 pb-6 bg-muted/30 rounded-b-xl flex items-center justify-between"
          >
            <p class="text-xs text-muted-foreground">
              {{ t("settings.workspace.options.retention.footer") }}
            </p>
            <Button
              size="sm"
              @click="saveWorkspaceSettings"
              :disabled="isUpdating || !hasRetentionChanges"
            >
              <Loader2 v-if="isUpdating" :size="16" class="mr-2 animate-spin" />
              {{ t("common.save") }}
            </Button>
          </CardFooter>
        </Card>

        <!-- Reviews Card: the approval policy for document reviews. Reviews
             run on the server, so a local workspace has none to configure. -->
        <Card
          v-if="!currentWorkspaceIsLocal"
          class="py-0 pt-6 rounded-xl border-border/50"
        >
          <CardHeader class="pb-4">
            <CardTitle
              class="text-xs font-medium tracking-wide uppercase text-muted-foreground"
              >{{ t("settings.workspace.reviews.title") }}</CardTitle
            >
            <CardDescription class="text-sm">{{
              t("settings.workspace.reviews.description")
            }}</CardDescription>
          </CardHeader>
          <CardContent class="space-y-6">
            <!-- Every redaction needs an approved review. -->
            <div class="flex items-center justify-between gap-4">
              <div class="space-y-0.5">
                <Label for="review-required" class="text-sm">
                  {{ t("settings.workspace.reviews.required.label") }}
                </Label>
                <p class="text-sm text-muted-foreground">
                  {{ t("settings.workspace.reviews.required.description") }}
                </p>
              </div>
              <Switch id="review-required" v-model="reviewRequired" class="shrink-0" />
            </div>
            <!-- Minimum approvals. -->
            <div class="flex items-center justify-between gap-4">
              <div class="space-y-0.5">
                <Label for="min-approvals" class="text-sm">
                  {{ t("settings.workspace.reviews.minApprovals.label") }}
                </Label>
                <p class="text-sm text-muted-foreground">
                  {{ t("settings.workspace.reviews.minApprovals.description") }}
                </p>
              </div>
              <Input
                id="min-approvals"
                v-model.number="minApprovals"
                type="number"
                min="1"
                max="100"
                class="h-9 w-20 shrink-0"
              />
            </div>
            <!-- Author may approve. -->
            <div class="flex items-center justify-between gap-4">
              <div class="space-y-0.5">
                <Label for="author-can-approve" class="text-sm">
                  {{ t("settings.workspace.reviews.authorCanApprove.label") }}
                </Label>
                <p class="text-sm text-muted-foreground">
                  {{
                    t(
                      "settings.workspace.reviews.authorCanApprove.description",
                    )
                  }}
                </p>
              </div>
              <Switch
                id="author-can-approve"
                v-model="authorCanApprove"
                class="shrink-0"
              />
            </div>
            <!-- Hold redacted files until a review approves them. -->
            <div class="flex items-center justify-between gap-4">
              <div class="space-y-0.5">
                <Label for="gate-downloads" class="text-sm">
                  {{ t("settings.workspace.reviews.gateDownloads.label") }}
                </Label>
                <p class="text-sm text-muted-foreground">
                  {{ t("settings.workspace.reviews.gateDownloads.description") }}
                </p>
              </div>
              <Switch id="gate-downloads" v-model="gateDownloads" class="shrink-0" />
            </div>
          </CardContent>
          <CardFooter
            class="border-t border-border/50 pb-6 bg-muted/30 rounded-b-xl flex items-center justify-between"
          >
            <p class="text-xs text-muted-foreground">
              {{ t("settings.workspace.reviews.footer") }}
            </p>
            <Button
              size="sm"
              @click="saveWorkspaceSettings"
              :disabled="isUpdating || !hasReviewChanges"
            >
              <Loader2 v-if="isUpdating" :size="16" class="mr-2 animate-spin" />
              {{ t("common.save") }}
            </Button>
          </CardFooter>
        </Card>

        <!-- Watched folder (desktop only): auto-upload files from a local folder
             into this workspace. -->
        <WatchedFolderCard
          v-if="isDesktop"
          :workspace-id="currentWorkspaceId ?? ''"
        />
      </div>
    </div>
  </div>
</template>
