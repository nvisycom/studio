<script setup lang="ts">
import type { AccountApiToken, TokenExpiration } from "@nvisy/sdk/datatypes";
import { Key, Loader2 } from "@lucide/vue";
import { toast } from "vue-sonner";

import {
	RenameTokenModal,
	TokenCreatedModal,
	TokensTable,
} from "#console/components/pages/tokens";
import { ConfirmDialog } from "#console/components/shared";
import { Button } from "#console/components/ui/button";
import {
	SettingsRow,
	SettingsSection,
	SettingsPage,
} from "#console/components/pages/settings";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "#console/components/ui/empty";
import { Input } from "#console/components/ui/input";

definePageMeta({
	pageCategory: "header.category.settings",
});

const { t } = useI18n();

useHead({ title: () => t("tokens.title") });

// API tokens are server/account-backed. In local-first mode (desktop, no
// account) the entry point is hidden, but the route is still reachable directly,
// so redirect out. Reactive and immediate — inert on web.
const { isDesktop } = usePlatform();
const { isAuthenticated } = useAuth();
watchEffect(() => {
	if (isDesktop.value && !isAuthenticated.value) navigateTo("/");
});

// Use the API tokens composable
const {
	tokens,
	isPending,
	error,
	createTokenAsync,
	isCreating,
	updateTokenAsync,
	revokeTokenAsync,
	isRevoking,
} = useApiTokens();

// The token listing flags which token authenticated the current request,
// so the active session can be marked and protected from bulk revoke.
const currentTokenId = computed<string | null>(
	() => tokens.value?.find((token) => token.current)?.id ?? null,
);

// Form state
const tokenName = ref("");
const tokenExpiration = ref<TokenExpiration>("in90Days");

// Modal state
const newTokenGenerated = ref<string | null>(null);
const isTokenCreatedModalOpen = ref(false);
const tokenToDelete = ref<AccountApiToken | null>(null);
const isDeleteDialogOpen = ref(false);
const isDeleteMultipleDialogOpen = ref(false);
const tokenToRename = ref<AccountApiToken | null>(null);
const isRenameDialogOpen = ref(false);

// Selection state — the current session's own token can't be bulk-revoked.
const tokensSelection = useSelection({
	items: computed(() => tokens.value ?? []),
	getKey: (token) => token.id,
	isSelectable: (token) => token.id !== currentTokenId.value,
});
const selectedTokens = tokensSelection.selected;

// Constants
const expirations = computed(() => [
	{ label: t("tokens.expiration.7days"), value: "in7Days" as TokenExpiration },
	{
		label: t("tokens.expiration.30days"),
		value: "in30Days" as TokenExpiration,
	},
	{
		label: t("tokens.expiration.90days"),
		value: "in90Days" as TokenExpiration,
	},
	{ label: t("tokens.expiration.1year"), value: "in1Year" as TokenExpiration },
	{ label: t("tokens.expiration.never"), value: "never" as TokenExpiration },
]);

// Token creation
async function createToken() {
	if (!tokenName.value.trim()) return;

	try {
		const result = await createTokenAsync({
			displayName: tokenName.value,
			expiresIn: tokenExpiration.value,
		});

		// The result contains the JWT token (only shown once)
		newTokenGenerated.value = result.token || null;
		isTokenCreatedModalOpen.value = true;
		toast.success(t("tokens.messages.tokenCreated"));

		// Reset form
		tokenName.value = "";
		tokenExpiration.value = "in90Days";
	} catch (err) {
		toast.error(t("tokens.errors.createFailed"), {
			description: getErrorMessage(err, t("tokens.errors.createFailed")),
		});
	}
}

function closeTokenCreatedModal() {
	isTokenCreatedModalOpen.value = false;
	newTokenGenerated.value = null;
}

// Token deletion (revocation)
function openDeleteDialog(token: AccountApiToken) {
	tokenToDelete.value = token;
	isDeleteDialogOpen.value = true;
}

async function deleteToken() {
	if (!tokenToDelete.value) return;

	try {
		await revokeTokenAsync(tokenToDelete.value.id);
		isDeleteDialogOpen.value = false;
		tokenToDelete.value = null;
		toast.success(t("tokens.messages.tokenRevoked"));
	} catch (err) {
		toast.error(t("tokens.errors.revokeFailed"), {
			description: getErrorMessage(err, t("tokens.errors.revokeFailed")),
		});
	}
}

function openDeleteMultipleDialog() {
	isDeleteMultipleDialogOpen.value = true;
}

async function deleteSelectedTokens() {
	// Guard against a double-confirm firing concurrent revocations.
	if (isRevoking.value) return;
	const tokenIds = Array.from(selectedTokens.value);
	const results = await Promise.allSettled(
		tokenIds.map((tokenId) => revokeTokenAsync(tokenId)),
	);

	const failed = results.filter((r) => r.status === "rejected");
	const succeeded = results.filter((r) => r.status === "fulfilled");

	tokensSelection.clear();
	isDeleteMultipleDialogOpen.value = false;

	if (failed.length === 0) {
		toast.success(t("tokens.messages.tokensRevoked"));
	} else if (succeeded.length > 0) {
		toast.warning(t("tokens.messages.tokensPartiallyRevoked"), {
			description: t("tokens.errors.someRevokeFailed", {
				count: failed.length,
			}),
		});
	} else {
		toast.error(t("tokens.errors.revokeFailed"));
	}
}

// Token rename
function openRenameDialog(token: AccountApiToken) {
	tokenToRename.value = token;
	isRenameDialogOpen.value = true;
}

async function renameToken(newName: string) {
	if (!tokenToRename.value) return;

	try {
		await updateTokenAsync({
			tokenId: tokenToRename.value.id,
			updates: { displayName: newName },
		});
		isRenameDialogOpen.value = false;
		tokenToRename.value = null;
		toast.success(t("tokens.messages.tokenRenamed"));
	} catch (err) {
		toast.error(t("tokens.errors.renameFailed"), {
			description: getErrorMessage(err, t("tokens.errors.renameFailed")),
		});
	}
}
</script>

<template>
  <SettingsPage
    :title="t('sidebar.apiTokens')"
    :description="t('tokens.create.description')"
    wide
  >
    <div>

      <div class="flex flex-col gap-9">
        <!-- Create a token: its name and when it expires. -->
        <SettingsSection
          :title="t('tokens.create.title')"
          :hint="t('tokens.create.footer')"
        >
          <template #action>
            <Button
              type="button"
              size="sm"
              variant="outline"
              :disabled="!tokenName.trim() || isCreating"
              @click="createToken"
            >
              <Loader2 v-if="isCreating" :size="14" class="animate-spin" />
              <Key v-else :size="14" />
              {{ t("tokens.create.button") }}
            </Button>
          </template>
          <SettingsRow for="tokenName" :label="t('tokens.create.nameLabel')">
            <Input
              id="tokenName"
              v-model="tokenName"
              :placeholder="t('tokens.create.namePlaceholder')"
              class="h-8 w-60 text-[13px]"
            />
          </SettingsRow>
          <SettingsRow
            for="tokenExpiration"
            :label="t('tokens.create.expirationLabel')"
          >
            <Select v-model="tokenExpiration">
              <SelectTrigger id="tokenExpiration" class="h-8 w-60 text-[13px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="expiration in expirations"
                  :key="expiration.value"
                  :value="expiration.value"
                  class="text-sm font-normal"
                >
                  {{ expiration.label }}
                </SelectItem>
              </SelectContent>
            </Select>
          </SettingsRow>
        </SettingsSection>

        <!-- The account's tokens. -->
        <section>
          <h2 class="text-[13px] font-medium text-foreground">
            {{ t("tokens.list.title") }}
          </h2>
          <p class="mt-0.5 mb-2.5 text-[13px] text-muted-foreground">
            {{
              t(
                "tokens.list.description",
                { count: tokens?.length ?? 0 },
                tokens?.length ?? 0,
              )
            }}
          </p>
          <div v-if="isPending" class="flex items-center justify-center py-12">
            <Loader2 :size="20" class="animate-spin text-muted-foreground" />
          </div>
          <p v-else-if="error" class="py-6 text-sm text-destructive">
            {{ t("tokens.errors.loadFailed") }}
          </p>
          <TokensTable
            v-else-if="tokens && tokens.length > 0"
            :tokens="tokens"
            :selection="tokensSelection"
            :current-token-id="currentTokenId"
            @delete-token="openDeleteDialog"
            @delete-selected="openDeleteMultipleDialog"
            @rename-token="openRenameDialog"
          />
          <Empty v-else class="rounded-lg border border-dashed border-border/60">
            <EmptyHeader>
              <Key :size="28" class="mx-auto mb-3 text-muted-foreground" />
              <EmptyTitle>{{ t("tokens.empty.title") }}</EmptyTitle>
              <EmptyDescription>
                {{ t("tokens.empty.description") }}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
          <p class="mt-2 text-xs text-muted-foreground">
            {{ t("tokens.list.footer") }}
          </p>
        </section>
      </div>

      <!-- Token Created Modal -->
      <TokenCreatedModal
        :open="isTokenCreatedModalOpen"
        :token="newTokenGenerated"
        @update:open="closeTokenCreatedModal"
      />

      <!-- Delete Token Modal -->
      <ConfirmDialog
        :open="isDeleteDialogOpen"
        :title="t('tokens.modals.delete.title')"
        :description="
          t('tokens.modals.delete.description', {
            name: tokenToDelete?.displayName,
          })
        "
        :confirm-label="t('tokens.modals.delete.confirmButton')"
        :cancel-label="t('tokens.modals.delete.cancelButton')"
        @update:open="isDeleteDialogOpen = $event"
        @confirm="deleteToken"
      >
        <template v-if="tokenToDelete" #details>
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-foreground">
              {{ tokenToDelete.displayName }}
            </p>
            <p class="text-xs text-muted-foreground">
              {{ t("tokens.modals.delete.lastUsed") }}:
              {{
                tokenToDelete.lastUsedAt
                  ? formatDateTime(tokenToDelete.lastUsedAt)
                  : t("tokens.modals.delete.never")
              }}
            </p>
          </div>
        </template>
      </ConfirmDialog>

      <!-- Delete Multiple Tokens Modal -->
      <ConfirmDialog
        :open="isDeleteMultipleDialogOpen"
        :title="t('tokens.modals.deleteMultiple.title')"
        :description="
          t(
            'tokens.modals.deleteMultiple.description',
            { count: selectedTokens.size },
            selectedTokens.size,
          )
        "
        :confirm-label="`${t('tokens.modals.deleteMultiple.confirmButton')} (${selectedTokens.size})`"
        :cancel-label="t('tokens.modals.deleteMultiple.cancelButton')"
        :is-loading="isRevoking"
        @update:open="isDeleteMultipleDialogOpen = $event"
        @confirm="deleteSelectedTokens"
      />

      <!-- Rename Token Modal -->
      <RenameTokenModal
        :open="isRenameDialogOpen"
        :token="tokenToRename"
        @update:open="isRenameDialogOpen = $event"
        @confirm="renameToken"
      />
    </div>
  </SettingsPage>
</template>
