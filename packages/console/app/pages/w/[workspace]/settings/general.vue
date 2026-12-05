<script setup lang="ts">
import { Copy, Check, Loader2 } from "@lucide/vue";
import { toast } from "vue-sonner";
import { Button } from "#console/components/ui/button";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import { Textarea } from "#console/components/ui/textarea";
import { AvatarUploadCard } from "#console/components/avatar";
import {
	SettingsRow,
	SettingsSection,
	SettingsPage,
} from "#console/components/pages/settings";
import { ConfirmDialog } from "#console/components/shared";

useHead({ title: "Workspace Settings" });

definePageMeta({
	pageCategory: "header.category.settings",
});

const { t } = useI18n();
// A local folder-workspace has no server avatar and no membership, so hide the
// avatar upload and "leave workspace" for it; name/description edits stay (they
// go through the local seam). Gated on the workspace's origin, not the session,
// so a server workspace keeps them even on desktop.
const {
	currentWorkspace,
	currentWorkspaceSlug,
	currentWorkspaceId,
	currentWorkspaceIsLocal: localWorkspace,
	isPending: isPendingWorkspaces,
	updateWorkspaceAsync,
	isUpdating,
	deleteWorkspaceAsync,
	isDeleting,
	uploadAvatarAsync,
	isUploadingAvatar,
	deleteAvatarAsync,
	isDeletingAvatar,
} = useWorkspaces();
const { resolveAvatarUrl } = useAvatarUrl();

const { leaveAsync, isLeaving } = useMembers();

// Local object-URL for instant feedback while an upload is in flight; cleared
// once the refreshed workspace carries the server-side avatarUrl.
const avatarPreview = ref("");
const avatarSrc = computed(
	() =>
		avatarPreview.value || resolveAvatarUrl(currentWorkspace.value?.avatarUrl),
);

// Form state - use empty string as initial value
const workspaceName = ref("");
const workspaceDescription = ref("");

const { copied: copiedWorkspaceId, copy } = useCopyToClipboard();

// Dialog state
const isLeaveDialogOpen = ref(false);
const isDeleteDialogOpen = ref(false);
const deleteConfirmName = ref("");
// The typed name starts over each time the dialog opens.
watch(isDeleteDialogOpen, (isOpen) => {
	if (!isOpen) deleteConfirmName.value = "";
});

// Initialize the form from workspace data whenever the loaded workspace changes
// (first load or a workspace switch). A single watcher avoids a reset-then-init
// race: separate watchers on the workspace and its slug both fire on a route
// change, and pre-flush order would let the reset blank the just-filled form.
watch(
	() => currentWorkspace.value,
	(workspace) => {
		if (!workspace) return;
		workspaceName.value = workspace.displayName;
		workspaceDescription.value = workspace.description ?? "";
	},
	{ immediate: true },
);

// Check if current user is owner
const isOwner = computed(() => currentWorkspace.value?.memberRole === "owner");

// Check if info has changed
const hasInfoChanges = computed(() => {
	if (!currentWorkspace.value) return false;
	return (
		workspaceName.value !== currentWorkspace.value.displayName ||
		workspaceDescription.value !== (currentWorkspace.value.description ?? "")
	);
});

// Functions
function copyWorkspaceId() {
	if (currentWorkspaceSlug.value) copy(currentWorkspaceSlug.value);
}

async function saveWorkspaceInfo() {
	const workspaceId = currentWorkspaceId.value;
	if (!workspaceId) return;

	try {
		await updateWorkspaceAsync({
			workspaceId,
			updates: {
				displayName: workspaceName.value,
				description: workspaceDescription.value || undefined,
			},
		});
		toast.success(t("settings.workspace.messages.saved"));
	} catch (err) {
		toast.error(t("settings.workspace.errors.saveFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	}
}

function pickAvatar() {
	const input = document.createElement("input");
	input.type = "file";
	input.accept = "image/*";
	input.onchange = (e) => {
		const file = (e.target as HTMLInputElement)?.files?.[0];
		if (file) uploadAvatar(file);
	};
	input.click();
}

async function uploadAvatar(file: File) {
	const workspaceId = currentWorkspaceId.value;
	if (!workspaceId) return;
	avatarPreview.value = URL.createObjectURL(file);
	try {
		await uploadAvatarAsync({ workspaceId, avatar: file });
		toast.success(t("settings.workspace.messages.avatarUploaded"));
	} catch (error) {
		toast.error(t("settings.workspace.errors.avatarUploadFailed"), {
			description: error instanceof Error ? error.message : undefined,
		});
	} finally {
		URL.revokeObjectURL(avatarPreview.value);
		avatarPreview.value = "";
	}
}

async function removeAvatar() {
	const workspaceId = currentWorkspaceId.value;
	if (!workspaceId) return;
	try {
		await deleteAvatarAsync(workspaceId);
		toast.success(t("settings.workspace.messages.avatarRemoved"));
	} catch (error) {
		toast.error(t("settings.workspace.errors.avatarRemoveFailed"), {
			description: error instanceof Error ? error.message : undefined,
		});
	}
}

async function handleLeaveWorkspace() {
	try {
		await leaveAsync();
		isLeaveDialogOpen.value = false;
		toast.success(t("settings.workspace.messages.left"));
		navigateTo("/");
	} catch (err) {
		toast.error(t("settings.workspace.errors.leaveFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	}
}

async function handleDeleteWorkspace() {
	const workspaceId = currentWorkspaceId.value;
	if (!workspaceId) return;

	try {
		await deleteWorkspaceAsync(workspaceId);
		isDeleteDialogOpen.value = false;
		deleteConfirmName.value = "";
		toast.success(t("settings.workspace.messages.deleted"));
		// Navigation is owned by the mutation's onSuccess (it picks the next
		// workspace, or "/" if none) once the list has refreshed — navigating
		// here too would race it and force "/" even when another exists.
	} catch (err) {
		toast.error(t("settings.workspace.errors.deleteFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	}
}

// Validate delete confirmation
const canDelete = computed(() => {
	if (!currentWorkspace.value) return false;
	return deleteConfirmName.value === currentWorkspace.value.displayName;
});
</script>

<template>
  <SettingsPage
    :title="t('header.tabs.settings.general')"
    :description="t('settings.workspace.generalDescription')"
  >
    <div
      v-if="isPendingWorkspaces"
      class="flex items-center justify-center py-12"
    >
      <Loader2 :size="24" class="animate-spin text-muted-foreground" />
    </div>

    <template v-else-if="currentWorkspace">

      <!-- Workspace avatar (server-only, hidden offline). -->
      <AvatarUploadCard
        v-if="!localWorkspace"
        :name="currentWorkspace.displayName"
        :src="avatarSrc"
        :label="t('settings.workspace.avatar.label')"
        :description="t('settings.workspace.avatar.description')"
        :footer="t('settings.workspace.avatar.footer')"
        :remove-label="t('settings.workspace.avatar.remove')"
        :is-uploading="isUploadingAvatar"
        :is-deleting="isDeletingAvatar"
        @pick="pickAvatar"
        @remove="removeAvatar"
      />

      <div class="flex flex-col gap-9">
        <!-- Name, handle, and description. -->
        <SettingsSection
          :title="t('settings.workspace.info.title')"
          :hint="t('settings.workspace.info.footer')"
        >
          <template #action>
            <Button
              size="sm"
              variant="outline"
              :disabled="isUpdating || !hasInfoChanges"
              @click="saveWorkspaceInfo"
            >
              <Loader2 v-if="isUpdating" :size="14" class="animate-spin" />
              {{ t("common.save") }}
            </Button>
          </template>
          <SettingsRow
            for="workspaceName"
            :label="t('settings.workspace.name.label')"
          >
            <Input
              id="workspaceName"
              v-model="workspaceName"
              :placeholder="t('settings.workspace.name.placeholder')"
              class="h-8 w-60 text-[13px]"
            />
          </SettingsRow>
          <SettingsRow
            for="workspaceId"
            :label="t('settings.workspace.id.label')"
            :description="t('settings.workspace.id.description')"
          >
            <div class="flex items-center gap-1">
              <Input
                id="workspaceId"
                :model-value="currentWorkspaceSlug ?? ''"
                readonly
                tabindex="-1"
                aria-readonly="true"
                class="h-8 w-52 font-mono text-xs text-muted-foreground"
              />
              <Button
                variant="ghost"
                size="icon-sm"
                class="size-8 text-muted-foreground"
                :title="t('settings.workspace.id.copy')"
                :aria-label="t('settings.workspace.id.copy')"
                @click="copyWorkspaceId"
              >
                <Check v-if="copiedWorkspaceId" :size="15" class="text-emerald-500" />
                <Copy v-else :size="15" />
              </Button>
            </div>
          </SettingsRow>
          <div class="px-4 py-3.5 text-[13px]">
            <label for="workspaceDescription" class="block font-medium text-foreground">
              {{ t("settings.workspace.description.label") }}
            </label>
            <p class="mt-0.5 text-muted-foreground">
              {{ t("settings.workspace.description.description") }}
            </p>
            <Textarea
              id="workspaceDescription"
              v-model="workspaceDescription"
              :placeholder="t('settings.workspace.description.placeholder')"
              class="mt-2.5 min-h-[72px] resize-none text-[13px]"
            />
          </div>
        </SettingsSection>

        <!-- Leaving and deleting: membership is server-only (hidden offline);
             deleting is for owners. What each costs is said once, in its
             confirmation. -->
        <SettingsSection
          v-if="!localWorkspace || isOwner"
          :title="t('settings.dangerZone')"
        >
          <SettingsRow
            v-if="!localWorkspace"
            :label="t('settings.workspace.leave.title')"
            :description="t('settings.workspace.leave.description')"
          >
            <Button
              size="sm"
              variant="outline"
              class="text-destructive hover:bg-destructive/10 hover:text-destructive"
              :disabled="isLeaving"
              @click="isLeaveDialogOpen = true"
            >
              <Loader2 v-if="isLeaving" :size="14" class="animate-spin" />
              {{ t("settings.workspace.leave.button") }}
            </Button>
          </SettingsRow>
          <SettingsRow
            v-if="isOwner"
            :label="t('settings.workspace.delete.title')"
            :description="t('settings.workspace.delete.description')"
          >
            <Button
              size="sm"
              variant="outline"
              class="text-destructive hover:bg-destructive/10 hover:text-destructive"
              :disabled="isDeleting"
              @click="isDeleteDialogOpen = true"
            >
              <Loader2 v-if="isDeleting" :size="14" class="animate-spin" />
              {{ t("settings.workspace.delete.button") }}
            </Button>
          </SettingsRow>
        </SettingsSection>
      </div>
    </template>

    <!-- No workspace state -->
    <div v-else class="flex items-center justify-center py-12">
      <p class="text-sm text-muted-foreground">
        {{ t("settings.workspace.noWorkspace") }}
      </p>
    </div>

    <ConfirmDialog
      v-model:open="isLeaveDialogOpen"
      :title="t('settings.workspace.leave.dialog.title')"
      :description="t('settings.workspace.leave.dialog.description')"
      :confirm-label="t('settings.workspace.leave.confirm')"
      :cancel-label="t('common.cancel')"
      :is-loading="isLeaving"
      @confirm="handleLeaveWorkspace"
    />

    <!-- Deleting asks for the workspace's name, typed out. -->
    <ConfirmDialog
      v-model:open="isDeleteDialogOpen"
      :title="t('settings.workspace.delete.dialog.title')"
      :description="
        t('settings.workspace.delete.dialog.description', {
          name: currentWorkspace?.displayName,
        })
      "
      :confirm-label="t('settings.workspace.delete.confirm')"
      :cancel-label="t('common.cancel')"
      :is-loading="isDeleting"
      :confirm-disabled="!canDelete"
      @confirm="handleDeleteWorkspace"
    >
      <template #details>
        <div class="space-y-1.5">
          <Label for="deleteConfirm">
            {{
              t("settings.workspace.delete.dialog.confirmLabel", {
                name: currentWorkspace?.displayName,
              })
            }}
          </Label>
          <Input
            id="deleteConfirm"
            v-model="deleteConfirmName"
            :placeholder="currentWorkspace?.displayName"
            autocomplete="off"
          />
        </div>
      </template>
    </ConfirmDialog>
  </SettingsPage>
</template>
