<script setup lang="ts">
import type { WorkspaceMember, WorkspaceRole } from "@nvisy/sdk/datatypes";
import { Loader2 } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import { Label } from "#console/components/ui/label";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#console/components/ui/dialog";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";

interface Props {
	open?: boolean;
	member?: WorkspaceMember | null;
	isLoading?: boolean;
}

interface Emits {
	(e: "update:open", value: boolean): void;
	(e: "confirm", role: WorkspaceRole): void;
}

const props = withDefaults(defineProps<Props>(), {
	open: false,
	member: null,
	isLoading: false,
});

const emit = defineEmits<Emits>();

const { t } = useI18n();

const selectedRole = ref<WorkspaceRole>("editor");

// Reset the selected role whenever the member changes or the modal reopens.
watch(
	[() => props.open, () => props.member],
	() => {
		if (props.member) {
			selectedRole.value = props.member.memberRole;
		}
	},
	{ immediate: true },
);

const roles: WorkspaceRole[] = ["admin", "editor", "reviewer"];

const hasChanges = computed(() => {
	return props.member && selectedRole.value !== props.member.memberRole;
});

function handleOpenChange(open: boolean): void {
	emit("update:open", open);
}

function confirm(): void {
	emit("confirm", selectedRole.value);
}

function cancel(): void {
	emit("update:open", false);
}
</script>

<template>
  <Dialog :open="open" @update:open="handleOpenChange">
    <DialogContent class="max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t("members.modals.edit.title") }}</DialogTitle>
        <DialogDescription>
          {{ t("members.modals.edit.description") }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-6 py-6">
        <!-- WorkspaceMember Info -->
        <div>
          <Label
            class="mb-2 text-sm font-medium text-foreground"
          >
            {{ t("members.modals.edit.memberLabel") }}
          </Label>
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-foreground">
              {{ member?.displayName }}
            </p>
            <p class="truncate text-xs text-muted-foreground">
              {{ member?.emailAddress }}
            </p>
          </div>
        </div>

        <!-- Role Selector -->
        <div>
          <Label
            class="mb-2 text-sm font-medium text-foreground"
          >
            {{ t("members.modals.edit.roleLabel") }}
          </Label>
          <Select v-model="selectedRole">
            <SelectTrigger class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="role in roles" :key="role" :value="role">
                {{ t(`members.roles.${role}`) }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <DialogFooter>
        <Button size="sm" variant="ghost" @click="cancel" :disabled="isLoading">
          {{ t("common.cancel") }}
        </Button>
        <Button size="sm" @click="confirm" :disabled="!hasChanges || isLoading">
          <Loader2 v-if="isLoading" :size="14" class="animate-spin" />
          {{ t("common.save") }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
