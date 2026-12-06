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
import {
	FilterOptions,
	TableSearch,
} from "#console/components/ui/virtual-table";
import {
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
} from "#console/components/ui/dropdown-menu";
import { MembersTable, InvitesTable } from "#console/components/pages/team";

const props = defineProps<{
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

// The role filter's "any" option stands for no filter; the sort options encode
// field and order as "field|order".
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

const activeFilterCount = computed(
	() => Number(!!selectedRoleFilter.value) + Number(!!searchQuery.value.trim()),
);
function resetFilters() {
	selectedRoleFilter.value = null;
	searchQuery.value = "";
}

// One table at a time, each with its own rows, selection and row actions; the
// toolbar, filters and sort around it are the same for both.
const table = computed(() =>
	activeTab.value === "members"
		? {
				component: MembersTable,
				props: {
					members: props.members,
					loading: props.isLoadingMembers,
					selection: props.membersSelection,
				},
				on: {
					remove: (id: string) => emit("removeMember", id),
					edit: (id: string) => emit("editMember", id),
					deleteSelected: () => emit("deleteSelectedMembers"),
				},
			}
		: {
				component: InvitesTable,
				props: {
					invites: props.invites,
					loading: props.isLoadingInvites,
					selection: props.invitesSelection,
				},
				on: {
					cancel: (id: string) => emit("cancelInvite", id),
					cancelSelected: () => emit("cancelSelectedInvites"),
				},
			},
);
</script>

<template>
  <!-- The Members / Pending invites tabs sit in the app header like other
       sections' tabs; the invite action sits in the table toolbar, next to View. -->
  <HeaderSocket>
    <HeaderTabs
      v-model="activeTab"
      :label="t('settings.pages.members')"
      :tabs="[
        { value: 'members', label: t('members.page.tabs.teamMembers') },
        { value: 'invites', label: t('members.page.tabs.pendingInvites') },
      ]"
    />
  </HeaderSocket>

  <div class="relative min-h-0 flex-1">
    <component
      :is="table.component"
      :key="activeTab"
      v-bind="table.props"
      :active-filter-count="activeFilterCount"
      v-on="table.on"
      @reset-filters="resetFilters"
    >
      <template #toolbar-search>
        <TableSearch v-model="searchQuery" :placeholder="t('members.forms.search.placeholder')" />
      </template>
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
      <template #empty-action>
        <Button size="sm" @click="emit('invite')">
          <UserPlus :size="16" />
          {{ t("members.modals.invite.title") }}
        </Button>
      </template>
      <template #toolbar-actions>
        <Button size="sm" @click="emit('invite')">
          <UserPlus :size="16" />
          {{ t("members.modals.invite.title") }}
        </Button>
      </template>
    </component>
  </div>
</template>
