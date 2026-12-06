<script setup lang="ts">
import type { WorkspacePolicySummary } from "@nvisy/sdk/datatypes";
import type { RowAction } from "#console/components/pages/RowActions.vue";
import type { VirtualColumn } from "#console/components/ui/virtual-table";
import { HeaderSocket, SectionTabs } from "#console/components/layout/header";
import {
	ArrowUpCircle,
	Loader2,
	Pencil,
	Plus,
	ShieldCheck,
	Trash2,
} from "@lucide/vue";
import { personLabel } from "#console/utils/naming";
import {
	FilterOptions,
	VirtualTable,
} from "#console/components/ui/virtual-table";
import { Button } from "#console/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#console/components/ui/dialog";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import { ConfirmDialog } from "#console/components/shared";
import { toast } from "vue-sonner";

const { t } = useI18n();
const { relativeTime } = useRelativeTime();
const { resolveAvatarUrl } = useAvatarUrl();
const { wLink } = useWorkspaceLink();
const sectionTabs = useSectionTabs();

useHead({ title: "Policies" });

definePageMeta({
	pageCategory: "header.category.policies",
});

const {
	policies,
	isLoading,
	deletePolicyAsync,
	isDeleting,
	promotePolicyAsync,
	isPromoting,
} = usePolicies();

const policyToDelete = ref<WorkspacePolicySummary | null>(null);

// Promote a derived policy: a prompt for the new name, then the promotion.
const policyToPromote = ref<WorkspacePolicySummary | null>(null);
const promoteName = ref("");
function startPromote(policy: WorkspacePolicySummary) {
	policyToPromote.value = policy;
	promoteName.value = "";
}
async function confirmPromote() {
	const policy = policyToPromote.value;
	const displayName = promoteName.value.trim();
	if (!policy || !displayName) return;
	try {
		await promotePolicyAsync({ policyId: policy.id, displayName });
		toast.success(t("policies.toast.promoted"));
		policyToPromote.value = null;
	} catch (error) {
		toast.error(t("policies.toast.promoteFailed"), {
			description: error instanceof Error ? error.message : undefined,
		});
	}
}

// A policy opens in its own editor page; "New policy" goes there too.
const { open: openCreate } = useCreatePolicy();
function openEdit(policy: WorkspacePolicySummary) {
	navigateTo(wLink(`/policies/${policy.id}`));
}

// Filter by kind. The page already fetches the whole list, so this is a cheap
// client-side narrow (no refetch) across All / Authored / Derived.
const kindFilter = ref<"all" | "authored" | "derived">("all");
const KIND_FILTERS = ["all", "authored", "derived"] as const;

type PolicyRow = WorkspacePolicySummary;
const policyRows = computed<PolicyRow[]>(() =>
	(policies.value ?? []).filter(
		(p) => kindFilter.value === "all" || p.kind === kindFilter.value,
	),
);

const columns = computed<VirtualColumn<PolicyRow>[]>(() => [
	{
		key: "name",
		header: t("policies.table.name"),
		cell: (p) => ({
			type: "primary",
			title: p.displayName,
			subtitle: p.description,
			maxWidth: "max-w-md",
		}),
	},
	{
		key: "kind",
		header: t("policies.table.kind"),
		width: "120px",
		cell: (p) => ({
			type: "badge",
			label: t(`policies.kind.${p.kind}`),
			variant: p.kind === "derived" ? "secondary" : "outline",
		}),
	},
	{
		key: "creator",
		header: t("policies.table.creator"),
		width: "200px",
		cell: (p) => ({
			type: "avatar",
			name: personLabel(p.createdBy),
			src: resolveAvatarUrl(p.createdBy.avatarUrl),
		}),
	},
	{
		key: "created",
		header: t("policies.table.created"),
		width: "120px",
		cell: (p) => ({
			type: "text",
			value: relativeTime(p.createdAt),
			muted: true,
		}),
	},
	{
		key: "updated",
		header: t("policies.table.updated"),
		width: "120px",
		cell: (p) => ({
			type: "text",
			value: relativeTime(p.updatedAt),
			muted: true,
		}),
	},
]);

/** Right-click / ⋯ actions for a policy row. */
function rowActions(policy: PolicyRow): RowAction[] {
	const derived = policy.kind === "derived";
	return [
		// Derived policies are immutable (minted from labels), so promote them to an
		// editable authored policy instead of editing in place.
		...(derived
			? [
					{
						key: "promote",
						label: t("policies.table.promote"),
						icon: ArrowUpCircle,
						select: () => startPromote(policy),
					},
				]
			: [
					{
						key: "edit",
						label: t("policies.table.edit"),
						icon: Pencil,
						select: () => openEdit(policy),
					},
				]),
		{
			key: "delete",
			label: t("policies.table.delete"),
			icon: Trash2,
			danger: true,
			select: () => {
				policyToDelete.value = policy;
			},
		},
	];
}

async function confirmDelete() {
	const policy = policyToDelete.value;
	if (!policy) return;
	try {
		await deletePolicyAsync(policy.id);
		toast.success(t("policies.toast.deleted"));
		policyToDelete.value = null;
	} catch (error) {
		toast.error(t("policies.toast.deleteFailed"), {
			description: error instanceof Error ? error.message : undefined,
		});
	}
}
</script>

<template>
  <!-- Edge to edge in the content panel; the table fills and scrolls. -->
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex min-h-0 w-full flex-1 flex-col">
      <!-- Section tabs live in the app header via the socket. -->
      <HeaderSocket>
        <SectionTabs :tabs="sectionTabs.policies.value" />
      </HeaderSocket>

      <!-- Bare full-width table, filling the remaining height. Its toolbar row
           carries the kind filter and the page actions, next to View. -->
      <div class="relative min-h-0 flex-1">
        <VirtualTable
          :rows="policyRows"
          :loading="isLoading"
          :active-filter-count="Number(kindFilter !== 'all')"
          @reset-filters="kindFilter = 'all'"
          :columns="columns"
          :row-actions="rowActions"
          @row-click="openEdit"
          :menu-label="t('policies.table.menu')"
          :empty="{
            icon: ShieldCheck,
            title: t('policies.empty.title'),
            description: t('policies.empty.description'),
          }"
        >
          <template #toolbar-filters>
            <!-- Kind filter: narrow to authored / derived (client-side). -->
            <FilterOptions
              v-model="kindFilter"
              :label="t('policies.filter.label')"
              :options="KIND_FILTERS.map((k) => ({ value: k, label: t(`policies.filter.${k}`) }))"
            />
          </template>
          <template #empty-action>
            <Button size="sm" variant="outline" @click="openCreate">
              {{ t("policies.create") }}
            </Button>
            <Button as-child size="sm" variant="ghost">
              <NuxtLink :to="wLink('/policies/templates')">
                {{ t("header.tabs.policies.templates") }}
              </NuxtLink>
            </Button>
          </template>
          <template #toolbar-actions>
            <Button size="sm" @click="openCreate">
              <Plus :size="14" />
              {{ t("policies.create") }}
            </Button>
          </template>
        </VirtualTable>
      </div>

      <!-- Delete confirm -->
      <ConfirmDialog
        :open="!!policyToDelete"
        :title="
          t('policies.delete.title', { name: policyToDelete?.displayName })
        "
        :description="t('policies.delete.description')"
        :confirm-label="t('policies.delete.confirm')"
        :cancel-label="t('policies.delete.cancel')"
        :is-loading="isDeleting"
        @update:open="(v) => !v && (policyToDelete = null)"
        @confirm="confirmDelete"
      />

      <!-- Promote a derived policy to an authored one: it needs a real name. -->
      <Dialog
        :open="!!policyToPromote"
        @update:open="(v) => !v && (policyToPromote = null)"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{{ t("policies.promote.title") }}</DialogTitle>
            <DialogDescription>
              {{ t("policies.promote.description") }}
            </DialogDescription>
          </DialogHeader>
          <form class="space-y-2" @submit.prevent="confirmPromote">
            <Label for="promote-name">{{ t("policies.promote.nameLabel") }}</Label>
            <Input
              id="promote-name"
              v-model="promoteName"
              autofocus
              :maxlength="255"
              :placeholder="t('policies.promote.namePlaceholder')"
            />
          </form>
          <DialogFooter>
            <Button size="sm" variant="ghost" @click="policyToPromote = null">
              {{ t("common.cancel") }}
            </Button>
            <Button
              size="sm"
              :disabled="!promoteName.trim() || isPromoting"
              @click="confirmPromote"
            >
              <Loader2
                v-if="isPromoting"
                :size="14" class="animate-spin"
              />
              {{ t("policies.promote.confirm") }}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  </div>
</template>
