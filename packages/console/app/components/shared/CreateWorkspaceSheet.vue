<script setup lang="ts">
import type { Component } from "vue";
import {
	Loader2,
	ChevronDown,
	HardDrive,
	Cloud,
	FolderOpen,
	Check,
} from "@lucide/vue";
import { RadioGroupItem, RadioGroupRoot } from "reka-ui";
import { toast } from "vue-sonner";
import type { CreateWorkspace, RasterPolicy } from "@nvisy/sdk/datatypes";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "#console/components/ui/collapsible";
import { Button } from "#console/components/ui/button";
import { Input } from "#console/components/ui/input";
import { Switch } from "#console/components/ui/switch";
import { Label } from "#console/components/ui/label";
import { Textarea } from "#console/components/ui/textarea";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";
import { Alert, AlertDescription } from "#console/components/ui/alert";
import { RetentionFields } from "#console/components/pages/settings";
import { RASTER_POLICIES } from "#console/utils/raster";
import {
	defaultRetentionForm,
	formToRetention,
	retentionValuesEqual,
} from "#console/utils/retention";
import { slugify } from "#console/utils/naming";
import SidePanel from "./SidePanel.vue";

const { t } = useI18n();
const open = defineModel<boolean>("open", { required: true });

const { createWorkspaceAsync, isCreating, createError } = useWorkspaces();
const { isAuthenticated } = useAuth();
const { host } = useNativeHost();

// The two workspace kinds, each available on its own axis: a local folder-
// workspace needs the native folder-picker capability (desktop, no account); a
// remote one needs a session. On signed-in desktop both are offered; on web only
// remote; on logged-out desktop only local.
const canLocal = computed(() => !!host.value.pickFolder);
const canRemote = isAuthenticated;
type Mode = "local" | "remote";
const mode = ref<Mode>("remote");
const MODE_OPTIONS: {
	value: Mode;
	icon: Component;
	title: string;
	hint: string;
}[] = [
	{
		value: "local",
		icon: HardDrive,
		title: "typeLocalTitle",
		hint: "typeLocalHint",
	},
	{
		value: "remote",
		icon: Cloud,
		title: "typeRemoteTitle",
		hint: "typeRemoteHint",
	},
];
// Both kinds offered → a real choice; one kind → that one, no card row.
const showTypeChoice = computed(() => canLocal.value && canRemote.value);

// Shared form state
const displayName = ref("");
const description = ref("");

// Remote-only form state. The slug is immutable and always derived from the
// workspace name.
const slug = computed(() => slugify(displayName.value));
const raster = ref<RasterPolicy>("auto");
const retention = ref(defaultRetentionForm());
const changedRetention = computed(() => {
	const values = formToRetention(retention.value);
	const defaults = formToRetention(defaultRetentionForm());
	return retentionValuesEqual(values, defaults) ? undefined : values;
});

// Review approval policy (SDK defaults: one approval; the author may approve).
const minApprovals = ref(1);
const authorCanApprove = ref(true);

// Local-only form state
const folder = ref<string | null>(null);

// Collapsible sections (remote advanced)
const advancedOpen = ref(false);
const retentionOpen = ref(false);

const isFormValid = computed(() => {
	if (displayName.value.trim().length < 3) return false;
	// A local workspace also needs a folder chosen.
	if (mode.value === "local") return !!folder.value;
	return true;
});

function resetForm() {
	displayName.value = "";
	description.value = "";
	raster.value = "auto";
	retention.value = defaultRetentionForm();
	minApprovals.value = 1;
	authorCanApprove.value = true;
	folder.value = null;
	advancedOpen.value = false;
	retentionOpen.value = false;
}

// Opening defaults the mode to the only (or the richer) kind available;
// closing clears the form.
watch(open, (isOpen) => {
	if (isOpen) mode.value = canRemote.value ? "remote" : "local";
	else resetForm();
});

// Pick the folder for a local workspace; default the name from its last segment.
const isChoosingFolder = ref(false);
async function chooseFolder() {
	const pickFolder = host.value.pickFolder;
	if (!pickFolder || isChoosingFolder.value) return;
	isChoosingFolder.value = true;
	try {
		const picked = await pickFolder();
		if (!picked) return; // Cancelled.
		folder.value = picked;
		if (!displayName.value.trim())
			displayName.value =
				folderName(picked) ?? t("workspace.create.defaultName");
	} catch (error) {
		toast.error(t("workspace.create.folderError"), {
			description: getErrorMessage(error, t("common.errors.tryAgain")),
		});
	} finally {
		isChoosingFolder.value = false;
	}
}

async function createWorkspace() {
	const name = displayName.value.trim();
	// A local workspace carries its folder (and skips the server-only settings);
	// a remote one carries the slug + raster/retention. Retention is sent only
	// when it differs from the server's default, which then applies as-is.
	const workspaceData: CreateWorkspace =
		mode.value === "local"
			? ({ displayName: name, folder: folder.value } as CreateWorkspace)
			: {
					displayName: name,
					...(slug.value && { handle: slug.value }),
					description: description.value.trim() || undefined,
					settings: {
						raster: raster.value,
						retention: changedRetention.value,
						review: {
							minApprovals: minApprovals.value,
							authorCanApprove: authorCanApprove.value,
						},
					},
				};

	try {
		await createWorkspaceAsync(workspaceData);
		open.value = false;
	} catch {
		// Error surfaced reactively via createError in the template.
	}
}

const folderDisplay = computed(() => shortFolderPath(folder.value ?? ""));
</script>

<template>
  <SidePanel
    v-model:open="open"
    :title="t('workspace.create.title')"
    :description="t('workspace.create.description')"
  >
    <form
      id="create-workspace-form"
      @submit.prevent="isFormValid && !isCreating && createWorkspace()"
    >
      <div class="space-y-5">
        <!-- Error Alert -->
        <Alert v-if="createError" variant="destructive">
          <AlertDescription>
            {{ createError.message || t("workspace.create.error") }}
          </AlertDescription>
        </Alert>

        <!-- Type choice (only when both kinds are available). -->
        <RadioGroupRoot
          v-if="showTypeChoice"
          v-model="mode"
          :aria-label="t('workspace.create.typeLabel')"
          orientation="horizontal"
          class="grid grid-cols-2 gap-3"
        >
          <RadioGroupItem
            v-for="opt in MODE_OPTIONS"
            :key="opt.value"
            :value="opt.value"
            class="flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            :class="mode === opt.value
              ? 'border-foreground/30 bg-muted/50'
              : 'border-border/60 hover:bg-muted/40'"
          >
            <div class="flex w-full items-center gap-2">
              <component :is="opt.icon" :size="14" class="text-foreground" />
              <span class="text-[13px] font-medium">{{ t(`workspace.create.${opt.title}`) }}</span>
              <Check
                v-if="mode === opt.value"
                :size="14"
                class="ml-auto text-foreground"
              />
            </div>
            <span class="text-xs text-muted-foreground">
              {{ t(`workspace.create.${opt.hint}`) }}
            </span>
          </RadioGroupItem>
        </RadioGroupRoot>

        <!-- LOCAL: a folder + a name. -->
        <template v-if="mode === 'local'">
          <div class="space-y-1.5">
            <!-- Names the field, not the buttons: theirs say what they do. -->
            <Label as="p">{{ t("workspace.create.folderLabel") }}</Label>
            <div
              v-if="folder"
              class="flex items-center gap-2.5 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5"
            >
              <HardDrive :size="16" class="shrink-0 text-muted-foreground" />
              <span class="min-w-0 flex-1 truncate font-mono text-[13px]">{{ folderDisplay }}</span>
              <button
                type="button"
                class="shrink-0 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                @click="chooseFolder"
              >
                {{ t("workspace.create.folderChange") }}
              </button>
            </div>
            <Button
              v-else
              type="button"
              variant="outline"
              class="w-full justify-start"
              :disabled="isChoosingFolder"
              @click="chooseFolder"
            >
              <Loader2 v-if="isChoosingFolder" :size="14" class="animate-spin" />
              <FolderOpen v-else :size="14" />
              {{ t("workspace.create.folderChoose") }}
            </Button>
            <p class="text-xs text-muted-foreground">
              {{ t("workspace.create.folderHint") }}
            </p>
          </div>

          <div class="space-y-1.5">
            <Label for="local-name" required>
              {{ t("workspace.create.nameLabel") }}
            </Label>
            <Input
              id="local-name"
              v-model="displayName"
              :placeholder="t('workspace.create.namePlaceholder')"
              maxlength="100"
            />
          </div>
        </template>

        <!-- REMOTE: the full server form. -->
        <template v-else>
          <!-- Workspace Name + Slug -->
          <div class="space-y-5">
            <div class="space-y-1.5">
              <Label for="display-name" required>
                {{ t("workspace.create.nameLabel") }}
              </Label>
              <Input
                id="display-name"
                v-model="displayName"
                data-testid="workspace-name"
                :placeholder="t('workspace.create.namePlaceholder')"
                maxlength="100"
              />
            </div>
            <div class="space-y-1.5">
              <Label for="workspace-slug">{{
                t("workspace.create.slugLabel")
              }}</Label>
              <Input
                id="workspace-slug"
                :model-value="slug"
                readonly
                tabindex="-1"
                aria-readonly="true"
                class="font-mono text-sm text-muted-foreground"
                :placeholder="t('workspace.create.slugPlaceholder')"
              />
              <p class="text-xs text-muted-foreground">
                {{ t("workspace.create.slugHint") }}
              </p>
            </div>
          </div>

          <!-- Description -->
          <div class="space-y-1.5">
            <Label for="description">{{
              t("workspace.create.descriptionLabel")
            }}</Label>
            <Textarea
              id="description"
              v-model="description"
              :placeholder="t('workspace.create.descriptionPlaceholder')"
              class="min-h-[72px]"
              maxlength="200"
            />
          </div>

          <!-- Advanced Settings -->
          <Collapsible v-model:open="advancedOpen" class="space-y-3">
          <CollapsibleTrigger as-child>
            <button
              type="button"
              class="flex w-full items-center justify-between text-[13px] font-medium text-muted-foreground hover:text-foreground"
            >
              {{ t("workspace.create.advancedSettings") }}
              <ChevronDown
                :size="14"
                class="transition-transform"
                :class="advancedOpen ? 'rotate-180' : ''"
              />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent class="space-y-5">
            <!-- Raster policy -->
            <div class="flex items-center justify-between gap-4">
              <Label for="workspace-raster">{{
                t("settings.workspace.options.raster.label")
              }}</Label>
              <Select v-model="raster">
                <SelectTrigger id="workspace-raster" class="w-[200px] shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="p in RASTER_POLICIES" :key="p" :value="p">
                    {{ t(`settings.workspace.options.raster.policies.${p}`) }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <!-- Review: required approvals -->
            <div class="flex items-center justify-between gap-4">
              <Label for="workspace-min-approvals">{{
                t("settings.workspace.reviews.minApprovals.label")
              }}</Label>
              <Input
                id="workspace-min-approvals"
                v-model.number="minApprovals"
                type="number"
                min="1"
                max="100"
                class="w-20 shrink-0"
              />
            </div>

            <!-- Review: author can approve -->
            <div class="flex items-center justify-between gap-4">
              <Label for="workspace-author-can-approve">{{
                t("settings.workspace.reviews.authorCanApprove.label")
              }}</Label>
              <Switch
                id="workspace-author-can-approve"
                v-model="authorCanApprove"
                class="shrink-0"
              />
            </div>
          </CollapsibleContent>
        </Collapsible>

        <!-- Retention -->
        <Collapsible v-model:open="retentionOpen" class="space-y-3">
          <CollapsibleTrigger as-child>
            <button
              type="button"
              class="flex w-full items-center justify-between text-[13px] font-medium text-muted-foreground hover:text-foreground"
            >
              {{ t("settings.workspace.options.retention.label") }}
              <ChevronDown
                :size="14"
                class="transition-transform"
                :class="retentionOpen ? 'rotate-180' : ''"
              />
            </button>
          </CollapsibleTrigger>
            <CollapsibleContent>
              <RetentionFields v-model:retention="retention" />
            </CollapsibleContent>
          </Collapsible>
        </template>
      </div>

    </form>

    <template #footer>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="ml-auto"
        @click="open = false"
      >
        {{ t("workspace.create.cancelButton") }}
      </Button>
      <Button
        type="submit"
        form="create-workspace-form"
        size="sm"
        data-testid="workspace-submit"
        :disabled="!isFormValid || isCreating"
      >
        <Loader2 v-if="isCreating" :size="14" class="animate-spin" />
        {{
          mode === "local"
            ? t("workspace.create.submitLocalButton")
            : t("workspace.create.submitButton")
        }}
      </Button>
    </template>
  </SidePanel>
</template>
