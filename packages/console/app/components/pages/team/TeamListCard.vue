<script setup lang="ts">
import type {
	WorkspaceMember,
	WorkspaceInvite,
	MemberSortField,
	InviteSortField,
	Direction,
	WorkspaceRole,
} from "@nvisy/sdk/datatypes";
import type { Selection } from "#console/composables/useSelection";
import { UserPlus } from "@lucide/vue";
import { HeaderSocket, HeaderTabs } from "#console/components/layout/header";
import { Button } from "#console/components/ui/button";
import { TableSearch } from "#console/components/ui/virtual-table";
import { FilterOptions } from "#console/components/ui/virtual-table";
import {
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
} from "#console/components/ui/dropdown-menu";
import { MembersTable, InvitesTable } from "#console/components/pages/team";

defineProps<{
	members: WorkspaceMember[];
	invites: WorkspaceInvite[];
	isLoadingMembers: boolean;
	isLoadingInvites: boolean;
	membersSelection: Selection;
	invitesSelection: Selection;
}>();

const emit = defineEmits<{
	"update:searchQuery": [query: string];
	"update:roleFilter": [role: WorkspaceRole | null];
	"update:sorting": [
		sortBy: MemberSortField | InviteSortField,
		order: Direction,
	];
	removeMember: [memberId: string];
	editMember: [memberId: string];
	cancelInvite: [inviteId: string];
	deleteSelectedMembers: [];
	cancelSelectedInvites: [];
	invite: [];
}>();

const { t } = useI18n();

const activeTab = ref<"members" | "invites">("members");
const searchQuery = ref("");
const selectedRoleFilter = ref<WorkspaceRole | null>(null);
const selectedSortField = ref<MemberSortField | InviteSortField>("date");
const selectedSortOrder = ref<Direction>("descending");

// `Select` binds a single string, so the role filter uses an "any" sentinel and
// sorting encodes field + order as "field|order".
const ANY_ROLE = "any";

const roleFilters = computed(() => [
	{ value: ANY_ROLE, label: t("members.filters.anyRole") },
	{ value: "owner" as WorkspaceRole, label: t("members.roles.owner") },
	{ value: "admin" as WorkspaceRole, label: t("members.roles.admin") },
	{ value: "editor" as WorkspaceRole, label: t("members.roles.editor") },
	{ value: "reviewer" as WorkspaceRole, label: t("members.roles.reviewer") },
]);

const sortingOptions = computed(() => [
	{ value: "name|ascending", label: t("members.filters.sorting.nameAsc") },
	{ value: "name|descending", label: t("members.filters.sorting.nameDesc") },
	{ value: "date|descending", label: t("members.filters.sorting.dateNewest") },
	{ value: "date|ascending", label: t("members.filters.sorting.dateOldest") },
]);

const roleFilterValue = computed({
	get: () => selectedRoleFilter.value ?? ANY_ROLE,
	set: (value: string) => {
		selectedRoleFilter.value =
			value === ANY_ROLE ? null : (value as WorkspaceRole);
	},
});

const sortingValue = computed({
	get: () => `${selectedSortField.value}|${selectedSortOrder.value}`,
	set: (value: string) => {
		const [sortBy, order] = value.split("|") as [
			MemberSortField | InviteSortField,
			Direction,
		];
		selectedSortField.value = sortBy;
		selectedSortOrder.value = order;
		emit("update:sorting", sortBy, order);
	},
});

watch(searchQuery, (query) => emit("update:searchQuery", query));
watch(selectedRoleFilter, (role) => emit("update:roleFilter", role));
</script>

<template>
  <!-- The Members / Pending invites tabs sit in the app header like other
       sections' tabs; the invite action sits in the table toolbar, next to View. -->
  <HeaderSocket>
    <HeaderTabs
      v-model="activeTab"
      :label="t('header.category.team')"
      :tabs="[
        { value: 'members', label: t('members.page.tabs.teamMembers') },
        { value: 'invites', label: t('members.page.tabs.pendingInvites') },
      ]"
    />
  </HeaderSocket>

  <div class="relative min-h-0 flex-1">
    <!-- Members Tab -->
    <div v-if="activeTab === 'members'" class="h-full">
      <MembersTable
        :members="members"
        :loading="isLoadingMembers"
        :active-filter-count="Number(!!selectedRoleFilter) + Number(!!searchQuery.trim())"
        @reset-filters="selectedRoleFilter = null; searchQuery = ''"
        :selection="membersSelection"
        @remove="emit('removeMember', $event)"
        @edit="emit('editMember', $event)"
        @delete-selected="emit('deleteSelectedMembers')"
      >
        <template #toolbar-search><TableSearch v-model="searchQuery" :placeholder="t('members.forms.search.placeholder')" /></template>
        <template #toolbar-filters>
          <FilterOptions v-model="roleFilterValue" :label="t('members.filters.role')" :options="roleFilters" />
        </template>
        <template #display-options>
          <DropdownMenuLabel>{{ t("members.filters.sortBy") }}</DropdownMenuLabel>
          <DropdownMenuRadioGroup v-model="sortingValue">
            <DropdownMenuRadioItem v-for="option in sortingOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </template>
        <template #toolbar-actions>
          <Button size="sm" @click="emit('invite')">
            <UserPlus :size="16" />
            {{ t("members.modals.invite.title") }}
          </Button>
        </template>
      </MembersTable>
    </div>

    <!-- Pending Invites Tab -->
    <div v-else class="h-full">
      <InvitesTable
        :invites="invites"
        :loading="isLoadingInvites"
        :active-filter-count="Number(!!selectedRoleFilter) + Number(!!searchQuery.trim())"
        @reset-filters="selectedRoleFilter = null; searchQuery = ''"
        :selection="invitesSelection"
        @cancel="emit('cancelInvite', $event)"
        @cancel-selected="emit('cancelSelectedInvites')"
      >
        <template #toolbar-search><TableSearch v-model="searchQuery" :placeholder="t('members.forms.search.placeholder')" /></template>
        <template #toolbar-filters>
          <FilterOptions v-model="roleFilterValue" :label="t('members.filters.role')" :options="roleFilters" />
        </template>
        <template #display-options>
          <DropdownMenuLabel>{{ t("members.filters.sortBy") }}</DropdownMenuLabel>
          <DropdownMenuRadioGroup v-model="sortingValue">
            <DropdownMenuRadioItem v-for="option in sortingOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </template>
        <template #toolbar-actions>
          <Button size="sm" @click="emit('invite')">
            <UserPlus :size="16" />
            {{ t("members.modals.invite.title") }}
          </Button>
        </template>
      </InvitesTable>
    </div>
  </div>
</template>
