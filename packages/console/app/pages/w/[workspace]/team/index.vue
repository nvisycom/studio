<script setup lang="ts">
import type {
	WorkspaceMember,
	WorkspaceInvite,
	InviteExpiration,
	WorkspaceRole,
	ListWorkspaceMembers,
	ListWorkspaceInvites,
	MemberSortField,
	InviteSortField,
	Direction,
} from "@nvisy/sdk/datatypes";
import { toast } from "vue-sonner";

import {
	EditMemberModal,
	InviteMembersModal,
	TeamListCard,
} from "#console/components/pages/team";
import { ConfirmDialog } from "#console/components/shared";

useHead({ title: "Team" });

definePageMeta({
	pageCategory: "header.category.team",
	hideCategory: true,
});

const { t } = useI18n();

// Server-only: hidden from the nav for a local workspace; redirect out if its
// route is reached directly (bookmark / command menu) while local.
useServerOnlyPage();

// Filter & Sort State
const searchQuery = ref("");
const selectedRoleFilter = ref<WorkspaceRole | null>(null);
const selectedSortField = ref<MemberSortField | InviteSortField>("date");
const selectedSortOrder = ref<Direction>("descending");

// Build query objects for SDK
const membersQuery = computed<ListWorkspaceMembers>(() => ({
	...(selectedRoleFilter.value && { role: selectedRoleFilter.value }),
	sortBy: selectedSortField.value as MemberSortField,
	order: selectedSortOrder.value,
}));

const invitesQuery = computed<ListWorkspaceInvites>(() => ({
	...(selectedRoleFilter.value && { role: selectedRoleFilter.value }),
	// Map "name" to "email" for invites (members use "name", invites use "email")
	sortBy: (selectedSortField.value === "name"
		? "email"
		: selectedSortField.value) as InviteSortField,
	order: selectedSortOrder.value,
}));

// Use SDK composables with query params
const {
	members,
	isLoading: isLoadingMembers,
	removeMemberAsync,
	updateMemberAsync,
	isUpdatingMember,
	refresh: refreshMembers,
} = useMembers(membersQuery);

const {
	invites,
	isLoading: isLoadingInvites,
	sendInviteAsync,
	isSending,
	cancelInviteAsync,
	generateCodeAsync,
	isGenerating,
	refresh: refreshInvites,
} = useInvites(invitesQuery);

// Invite modal state. The generated join link is surfaced in the modal (URL +
// the role/expiry it was minted with), rather than only landing on the clipboard.
const isInviteModalOpen = ref(false);
const generatedLink = ref<string | null>(null);
const generatedRole = ref<WorkspaceRole | null>(null);
const generatedExpiry = ref<InviteExpiration | null>(null);

// Modal State
const memberToDelete = ref<WorkspaceMember | null>(null);
const isDeleteMemberDialogOpen = ref(false);
const isDeleteMultipleMembersDialogOpen = ref(false);
const memberToEdit = ref<WorkspaceMember | null>(null);
const isEditMemberDialogOpen = ref(false);
const inviteToCancel = ref<WorkspaceInvite | null>(null);
const isCancelInviteDialogOpen = ref(false);
const isCancelMultipleInvitesDialogOpen = ref(false);

// Client-side search filter (search isn't supported by SDK)
const filteredMembers = computed(() => {
	if (!members.value) return [];
	if (!searchQuery.value) return members.value;

	const query = searchQuery.value.toLowerCase();
	return members.value.filter(
		(member) =>
			member.displayName?.toLowerCase().includes(query) ||
			member.username.toLowerCase().includes(query) ||
			member.emailAddress.toLowerCase().includes(query),
	);
});

const pendingInvites = computed(() => {
	if (!invites.value) return [];
	return invites.value.filter((invite) => invite.inviteStatus === "pending");
});

const filteredInvites = computed(() => {
	if (!searchQuery.value) return pendingInvites.value;

	const query = searchQuery.value.toLowerCase();
	return pendingInvites.value.filter((invite) =>
		(invite.inviteeEmail ?? "").toLowerCase().includes(query),
	);
});

// Selection using composable
const membersSelection = useSelection({
	items: filteredMembers,
	getKey: (m) => m.username,
	isSelectable: (m) => m.memberRole !== "owner",
});

const invitesSelection = useSelection({
	items: filteredInvites,
	getKey: (i) => i.inviteId,
});

// ===== Invite Functions =====

function openInviteModal() {
	// Fresh link state each open, so a previous session's link never lingers.
	generatedLink.value = null;
	generatedRole.value = null;
	generatedExpiry.value = null;
	isInviteModalOpen.value = true;
}

// Invite several emails at once. Each is a separate call (the SDK invites one at
// a time); we report partial success rather than failing the whole batch on one
// bad address — mirroring the bulk member/invite actions below.
async function handleSendInvites(
	emails: string[],
	role: WorkspaceRole,
	expiry: InviteExpiration,
) {
	const results = await Promise.allSettled(
		emails.map((email) =>
			sendInviteAsync({
				inviteeEmail: email,
				invitedRole: role,
				expiresIn: expiry,
			}),
		),
	);

	const succeeded = results.filter((r) => r.status === "fulfilled").length;
	const failed = results.length - succeeded;

	if (succeeded > 0) await refreshInvites();

	if (failed === 0) {
		toast.success(t("members.messages.invitesSent", succeeded));
		isInviteModalOpen.value = false;
	} else if (succeeded > 0) {
		toast.warning(t("members.messages.invitesPartiallySent"), {
			description: t("members.errors.someInvitesFailed", { count: failed }),
		});
		isInviteModalOpen.value = false;
	} else {
		toast.error(t("members.errors.inviteFailed"));
	}
}

async function handleGenerateLink(
	role: WorkspaceRole,
	expiry: InviteExpiration,
) {
	try {
		const result = await generateCodeAsync({
			invitedRole: role,
			expiresIn: expiry,
		});
		generatedLink.value = `${window.location.origin}/join/${result.inviteCode}`;
		generatedRole.value = role;
		generatedExpiry.value = expiry;
		await refreshInvites();
	} catch (err) {
		toast.error(getErrorMessage(err, t("members.errors.linkFailed")));
	}
}

async function handleCopyGeneratedLink(onResult: (ok: boolean) => void) {
	if (!generatedLink.value) return onResult(false);
	try {
		await navigator.clipboard.writeText(generatedLink.value);
		toast.success(t("members.messages.linkCopied"));
		onResult(true);
	} catch {
		toast.error(t("members.errors.linkCopyFailed"));
		onResult(false);
	}
}

// ===== Member Deletion Functions =====

function openDeleteMemberDialog(memberId: string) {
	const member = members.value?.find((m) => m.username === memberId);
	if (member) {
		memberToDelete.value = member;
		isDeleteMemberDialogOpen.value = true;
	}
}

async function deleteMember() {
	if (!memberToDelete.value) return;

	try {
		await removeMemberAsync(memberToDelete.value.username);
		isDeleteMemberDialogOpen.value = false;
		memberToDelete.value = null;
		toast.success(t("members.messages.memberRemoved"));
	} catch (err) {
		toast.error(getErrorMessage(err, t("members.errors.removeFailed")));
	}
}

// ===== Member Edit Functions =====

function openEditMemberDialog(memberId: string) {
	const member = members.value?.find((m) => m.username === memberId);
	if (member) {
		memberToEdit.value = member;
		isEditMemberDialogOpen.value = true;
	}
}

async function editMember(role: WorkspaceRole) {
	if (!memberToEdit.value) return;

	try {
		await updateMemberAsync({
			username: memberToEdit.value.username,
			updates: { role },
		});
		isEditMemberDialogOpen.value = false;
		memberToEdit.value = null;
		toast.success(t("members.messages.memberUpdated"));
	} catch (err) {
		toast.error(getErrorMessage(err, t("members.errors.updateFailed")));
	}
}

async function deleteSelectedMembers() {
	const usernames = Array.from(membersSelection.selected.value);
	const results = await Promise.allSettled(
		usernames.map((username) => removeMemberAsync(username)),
	);

	const failed = results.filter((r) => r.status === "rejected");
	const succeeded = results.filter((r) => r.status === "fulfilled");

	// Refresh once after all operations complete to avoid race conditions
	if (succeeded.length > 0) {
		await refreshMembers();
	}

	membersSelection.clear();
	isDeleteMultipleMembersDialogOpen.value = false;

	if (failed.length === 0) {
		toast.success(t("members.messages.membersRemoved"));
	} else if (succeeded.length > 0) {
		toast.warning(t("members.messages.membersPartiallyRemoved"), {
			description: t("members.errors.someRemoveFailed", {
				count: failed.length,
			}),
		});
	} else {
		toast.error(t("members.errors.removeFailed"));
	}
}

// ===== Invite Cancellation Functions =====

function openCancelInviteDialog(inviteId: string) {
	const invite = invites.value?.find((i) => i.inviteId === inviteId);
	if (invite) {
		inviteToCancel.value = invite;
		isCancelInviteDialogOpen.value = true;
	}
}

async function cancelInvite() {
	if (!inviteToCancel.value) return;

	try {
		await cancelInviteAsync(inviteToCancel.value.inviteId);
		isCancelInviteDialogOpen.value = false;
		inviteToCancel.value = null;
		toast.success(t("members.messages.inviteCanceled"));
	} catch (err) {
		toast.error(getErrorMessage(err, t("members.errors.cancelFailed")));
	}
}

async function cancelSelectedInvites() {
	const inviteIds = Array.from(invitesSelection.selected.value);
	const results = await Promise.allSettled(
		inviteIds.map((inviteId) => cancelInviteAsync(inviteId)),
	);

	const failed = results.filter((r) => r.status === "rejected");
	const succeeded = results.filter((r) => r.status === "fulfilled");

	// Refresh once after all operations complete to avoid race conditions
	if (succeeded.length > 0) {
		await refreshInvites();
	}

	invitesSelection.clear();
	isCancelMultipleInvitesDialogOpen.value = false;

	if (failed.length === 0) {
		toast.success(t("members.messages.invitesCanceled"));
	} else if (succeeded.length > 0) {
		toast.warning(t("members.messages.invitesPartiallyCanceled"), {
			description: t("members.errors.someCancelFailed", {
				count: failed.length,
			}),
		});
	} else {
		toast.error(t("members.errors.cancelFailed"));
	}
}

function handleSortingChange(
	sortBy: MemberSortField | InviteSortField,
	order: Direction,
) {
	selectedSortField.value = sortBy;
	selectedSortOrder.value = order;
}
</script>

<template>
  <!-- Fixed-height page so the table fills and scrolls (like /documents). -->
  <div class="flex flex-1 flex-col gap-4 p-4 pt-4 pb-6 h-[calc(100vh-5.5rem)]">
    <div class="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 min-h-0">
      <!-- Inviting is an intentional action behind the button in the list
           header (opens the modal), rather than an always-open form. -->
      <InviteMembersModal
        :open="isInviteModalOpen"
        :is-sending="isSending"
        :is-generating="isGenerating"
        :generated-link="generatedLink"
        :generated-role="generatedRole"
        :generated-expiry="generatedExpiry"
        @update:open="isInviteModalOpen = $event"
        @send="handleSendInvites"
        @generate-link="handleGenerateLink"
        @copy-link="handleCopyGeneratedLink"
      />

      <TeamListCard
        @invite="openInviteModal"
        :members="filteredMembers"
        :invites="filteredInvites"
        :is-loading-members="isLoadingMembers"
        :is-loading-invites="isLoadingInvites"
        :members-selection="membersSelection"
        :invites-selection="invitesSelection"
        @update:search-query="searchQuery = $event"
        @update:role-filter="selectedRoleFilter = $event"
        @update:sorting="handleSortingChange"
        @remove-member="openDeleteMemberDialog"
        @edit-member="openEditMemberDialog"
        @cancel-invite="openCancelInviteDialog"
        @delete-selected-members="isDeleteMultipleMembersDialogOpen = true"
        @cancel-selected-invites="isCancelMultipleInvitesDialogOpen = true"
      />

      <!-- Modals -->
      <ConfirmDialog
        :open="isDeleteMemberDialogOpen"
        :title="t('members.modals.delete.title')"
        :description="
          t('members.modals.delete.description', {
            name: memberToDelete?.displayName,
          })
        "
        :confirm-label="t('members.modals.delete.confirmButton')"
        :cancel-label="t('members.modals.delete.cancelButton')"
        @update:open="isDeleteMemberDialogOpen = $event"
        @confirm="deleteMember"
      >
        <template v-if="memberToDelete" #details>
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-foreground">
              {{ memberToDelete.displayName }}
            </p>
            <p class="truncate text-xs text-muted-foreground">
              {{ memberToDelete.emailAddress }}
              <span v-if="memberToDelete.memberRole">
                · {{ t(`members.roles.${memberToDelete.memberRole}`) }}
              </span>
            </p>
          </div>
        </template>
      </ConfirmDialog>

      <ConfirmDialog
        :open="isDeleteMultipleMembersDialogOpen"
        :title="t('members.modals.deleteMultiple.title')"
        :description="
          t(
            'members.modals.deleteMultiple.description',
            membersSelection.selected.value.size,
          )
        "
        :confirm-label="t('members.modals.deleteMultiple.confirmButton')"
        :cancel-label="t('members.modals.deleteMultiple.cancelButton')"
        @update:open="isDeleteMultipleMembersDialogOpen = $event"
        @confirm="deleteSelectedMembers"
      />

      <EditMemberModal
        :open="isEditMemberDialogOpen"
        :member="memberToEdit"
        :is-loading="isUpdatingMember"
        @update:open="isEditMemberDialogOpen = $event"
        @confirm="editMember"
      />

      <ConfirmDialog
        :open="isCancelInviteDialogOpen"
        :title="t('members.modals.cancelInvite.title')"
        :description="t('members.modals.cancelInvite.description')"
        :confirm-label="t('members.modals.cancelInvite.confirmButton')"
        :cancel-label="t('members.modals.cancelInvite.keepButton')"
        @update:open="isCancelInviteDialogOpen = $event"
        @confirm="cancelInvite"
      >
        <template v-if="inviteToCancel" #details>
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-foreground">
              {{
                inviteToCancel.inviteeEmail ??
                t("members.table.status.linkInvite")
              }}
            </p>
            <p v-if="inviteToCancel.invitedRole" class="text-xs text-muted-foreground">
              {{ t(`members.roles.${inviteToCancel.invitedRole}`) }}
            </p>
          </div>
        </template>
      </ConfirmDialog>

      <ConfirmDialog
        :open="isCancelMultipleInvitesDialogOpen"
        :title="t('members.modals.cancelMultiple.title')"
        :description="
          t(
            'members.modals.cancelMultiple.description',
            invitesSelection.selected.value.size,
          )
        "
        :confirm-label="t('members.modals.cancelMultiple.confirmButton')"
        :cancel-label="t('members.modals.cancelMultiple.keepButton')"
        @update:open="isCancelMultipleInvitesDialogOpen = $event"
        @confirm="cancelSelectedInvites"
      />
    </div>
  </div>
</template>
