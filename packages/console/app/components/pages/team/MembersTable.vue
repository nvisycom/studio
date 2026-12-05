<script setup lang="ts">
import type { WorkspaceMember } from "@nvisy/sdk/datatypes";
import type {
	RowAction,
	BulkAction,
} from "#console/components/pages/RowActions.vue";
import type { Selection } from "#console/composables/useSelection";
import type { VirtualColumn } from "#console/components/ui/virtual-table";
import { Users, Trash2, UserCog } from "@lucide/vue";
import { VirtualTable } from "#console/components/ui/virtual-table";
import { personLabel } from "#console/utils/naming";

interface Props {
	loading?: boolean;
	activeFilterCount?: number;
	members: WorkspaceMember[];
	selection: Selection;
}

interface Emits {
	(e: "resetFilters"): void;
	(e: "remove", memberId: string): void;
	(e: "edit", memberId: string): void;
	(e: "deleteSelected"): void;
}

// The table keys rows by id; members are keyed by username, so expose it as id.
type MemberRow = WorkspaceMember & { id: string };

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const { t } = useI18n();
const { relativeTime } = useRelativeTime();
const { resolveAvatarUrl } = useAvatarUrl();

const rows = computed<MemberRow[]>(() =>
	props.members.map((m) => ({ ...m, id: m.username })),
);

// The owner can't be selected or acted on.
const isSelectable = (member: MemberRow) => member.memberRole !== "owner";

const columns = computed<VirtualColumn<MemberRow>[]>(() => [
	{
		key: "member",
		header: t("members.table.headers.member"),
		cell: (m) => ({
			type: "avatar",
			name: personLabel(m),
			src: resolveAvatarUrl(m.avatarUrl),
			size: "md",
			subtitle: m.emailAddress,
		}),
	},
	{
		key: "role",
		header: t("members.table.headers.role"),
		width: "140px",
		cell: (m) => ({
			type: "badge",
			label: t(`members.roles.${m.memberRole}`),
			capitalize: true,
		}),
	},
	{
		key: "joined",
		header: t("members.table.headers.joined"),
		width: "160px",
		cell: (m) => ({
			type: "text",
			value: relativeTime(m.createdAt),
			muted: true,
		}),
	},
]);

/** Edit + remove, both disabled for the owner. */
function rowActions(member: MemberRow): RowAction[] {
	const disabled = !isSelectable(member);
	return [
		{
			key: "edit",
			label: t("members.table.actions.edit"),
			icon: UserCog,
			disabled,
			select: () => emit("edit", member.username),
		},
		{
			key: "remove",
			label: t("members.table.actions.delete"),
			icon: Trash2,
			danger: true,
			disabled,
			separatorBefore: true,
			select: () => emit("remove", member.username),
		},
	];
}

function bulkAction(selected: Set<string>): BulkAction {
	return {
		label: t("members.table.actions.deleteSelected"),
		icon: Trash2,
		count: selected.size,
		select: () => emit("deleteSelected"),
	};
}
</script>

<template>
  <VirtualTable
    :rows="rows"
    :loading="loading"
    :active-filter-count="activeFilterCount"
    @reset-filters="emit('resetFilters')"
    :columns="columns"
    :selection="selection"
    :is-selectable="isSelectable"
    :row-actions="rowActions"
    :bulk-action="bulkAction"
    :empty="{
      icon: Users,
      title: t('members.table.empty.noMembers'),
      description: t('members.table.empty.noMembersDescription'),
    }"
  >
    <template v-if="$slots['display-options']" #display-options><slot name="display-options" /></template>
    <template v-if="$slots['empty-action']" #empty-action><slot name="empty-action" /></template>
    <template v-if="$slots.toolbar" #toolbar><slot name="toolbar" /></template>
    <template v-if="$slots['toolbar-search']" #toolbar-search><slot name="toolbar-search" /></template>
    <template v-if="$slots['toolbar-filters']" #toolbar-filters><slot name="toolbar-filters" /></template>
    <template v-if="$slots['toolbar-actions']" #toolbar-actions><slot name="toolbar-actions" /></template>
  </VirtualTable>
</template>
