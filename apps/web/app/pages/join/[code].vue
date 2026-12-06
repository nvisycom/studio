<script setup lang="ts">
import { Users, Shield, Clock, Check, XCircle, Loader2, X } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import { EntityAvatar } from "#console/components/avatar";
import type { WorkspaceRole } from "@nvisy/sdk/datatypes";

definePageMeta({
	layout: "default",
});

const { t } = useI18n();
const route = useRoute();

useHead({ title: () => t("invite.title") });

const {
	preview,
	isLoading,
	error,
	acceptAsync,
	isAccepting,
	declineAsync,
	isDeclining,
	replyError,
} = useInviteCode(() => route.params.code as string);
const isProcessing = computed(() => isAccepting.value || isDeclining.value);

const isExpired = computed(() => {
	if (!preview.value?.expiresAt) return false;
	return new Date(preview.value.expiresAt) < new Date();
});

function getRoleIcon(role: WorkspaceRole) {
	switch (role) {
		case "owner":
		case "admin":
			return Shield;
		default:
			return Users;
	}
}

function formatExpiryTime(expiresAt: string): string {
	const expiry = new Date(expiresAt);
	const now = new Date();
	const diffMs = expiry.getTime() - now.getTime();

	if (diffMs <= 0) return t("invite.expired");

	const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
	const diffDays = Math.floor(diffHours / 24);

	if (diffDays > 0) {
		return t("invite.expiresInDays", { days: diffDays });
	}
	return t("invite.expiresInHours", { hours: diffHours });
}

// A failed reply shows through `replyError`.
async function handleAccept() {
	const handle = preview.value?.workspaceHandle;
	try {
		await acceptAsync();
	} catch {
		return;
	}
	navigateTo(handle ? `/w/${handle}` : "/");
}

async function handleDecline() {
	try {
		await declineAsync();
	} catch {
		return;
	}
	navigateTo("/");
}
</script>

<template>
  <div class="flex min-h-full flex-1 flex-col items-center justify-center p-6">
    <div class="w-full max-w-md">
      <div
        v-if="isLoading"
        class="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground"
      >
        <Loader2 :size="22" class="animate-spin" />
        {{ t("invite.loading") }}
      </div>

      <div
        v-else-if="error"
        class="flex flex-col items-center py-12 text-center"
      >
        <XCircle class="mb-4 size-9 text-destructive" />
        <h1 class="text-xl font-medium tracking-tight text-foreground">
          {{ t("invite.error.title") }}
        </h1>
        <p class="mt-2 max-w-sm text-sm text-muted-foreground">
          {{ t("invite.error.description") }}
        </p>
      </div>

      <div
        v-else-if="isExpired"
        class="flex flex-col items-center py-12 text-center"
      >
        <Clock class="mb-4 size-9 text-amber-500" />
        <h1 class="text-xl font-medium tracking-tight text-foreground">
          {{ t("invite.expired") }}
        </h1>
        <p class="mt-2 max-w-sm text-sm text-muted-foreground">
          {{ t("invite.expiredDescription") }}
        </p>
      </div>

      <template v-else-if="preview">
        <div class="mb-8 text-center">
          <h1 class="text-xl font-medium tracking-tight text-foreground">
            {{ t("invite.title") }}
          </h1>
          <p class="mt-2 text-sm text-muted-foreground">
            {{ t("invite.subtitle") }}
          </p>
        </div>

        <!-- The workspace, and the role the invite grants until it expires. -->
        <div
          class="divide-y divide-border/60 rounded-lg border border-border/60 text-[13px]"
        >
          <div class="flex items-center gap-3 px-4 py-3.5">
            <EntityAvatar :name="preview.displayName" size="md" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-medium text-foreground">
                {{ preview.displayName }}
              </p>
              <p
                v-if="preview.description"
                class="mt-0.5 line-clamp-2 text-muted-foreground"
              >
                {{ preview.description }}
              </p>
            </div>
          </div>
          <div
            class="flex items-center justify-between gap-3 px-4 py-3 text-muted-foreground"
          >
            <span class="flex items-center gap-2">
              <component :is="getRoleIcon(preview.invitedRole)" class="size-4" />
              {{ t("invite.yourRole") }}:
              <span class="text-foreground">{{
                t(`members.roles.${preview.invitedRole}`)
              }}</span>
            </span>
            <span class="flex items-center gap-2">
              <Clock class="size-4" />
              {{ formatExpiryTime(preview.expiresAt) }}
            </span>
          </div>
        </div>

        <p
          v-if="replyError"
          role="alert"
          class="mt-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {{ getErrorMessage(replyError, t("invite.joinError")) }}
        </p>

        <div class="mt-5 flex gap-2">
          <Button class="h-9 flex-1" :disabled="isProcessing" @click="handleAccept">
            <Loader2 v-if="isAccepting" :size="16" class="animate-spin" />
            <Check v-else :size="16" />
            {{ isAccepting ? t("invite.joining") : t("invite.accept") }}
          </Button>
          <Button
            variant="outline"
            class="h-9 flex-1"
            :disabled="isProcessing"
            @click="handleDecline"
          >
            <Loader2 v-if="isDeclining" :size="16" class="animate-spin" />
            <template v-else>
              <X :size="16" />
              {{ t("invite.decline") }}
            </template>
          </Button>
        </div>
        <p class="mt-4 text-center text-xs text-muted-foreground">
          {{ t("invite.footer") }}
        </p>
      </template>
    </div>
  </div>
</template>
