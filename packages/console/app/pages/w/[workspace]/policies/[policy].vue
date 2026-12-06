<script setup lang="ts">
import type {
	CreateWorkspacePolicy,
	UpdateWorkspacePolicy,
} from "@nvisy/sdk/datatypes";
import { CircleAlert, Loader2 } from "@lucide/vue";
import { toast } from "vue-sonner";
import {
	HeaderBreadcrumb,
	HeaderSocket,
	HeaderTabs,
} from "#console/components/layout/header";
import { PolicyForm } from "#console/components/pages/policies";
import { EmptyState } from "#console/components/shared";
import { Button } from "#console/components/ui/button";

/**
 * A policy's editor, as its own page: `/policies/new` writes a new one,
 * `/policies/<id>` edits one. The header carries where it is, its two views
 * (rules, vocabulary), and saving; the form owns the policy's state.
 */
const { t } = useI18n();
const route = useRoute();
const { wLink } = useWorkspaceLink();

definePageMeta({
	pageCategory: "header.category.policies",
	hideCategory: true,
});

const policyId = computed(() => route.params.policy as string);
const isNew = computed(() => policyId.value === "new");

const {
	policy,
	isPending,
	error,
	createPolicyAsync,
	isCreating,
	updatePolicyAsync,
	isUpdating,
} = usePolicy(() => (isNew.value ? null : policyId.value));

// The editor shows once there's something to edit: a new policy, or a loaded one.
const isReady = computed(() => isNew.value || !!policy.value);

useHead({
	title: () =>
		isNew.value
			? t("policies.editor.newTitle")
			: (policy.value?.displayName ?? t("header.category.policies")),
});

// Derived policies are minted from labels and can't change in place; the list
// offers promoting them instead.
const isDerived = computed(() => policy.value?.kind === "derived");

const tab = ref<"rules" | "vocabulary">("rules");
const tabs = computed(() => [
	{ value: "rules" as const, label: t("policies.editor.tabs.rules") },
	{ value: "vocabulary" as const, label: t("policies.editor.tabs.vocabulary") },
]);

const form = ref<InstanceType<typeof PolicyForm> | null>(null);
const canSubmit = computed(() => !!form.value?.canSubmit);
const isDirty = computed(() => !!form.value?.hasChanges);
const isSaving = computed(() => isCreating.value || isUpdating.value);

async function handleCreate(input: CreateWorkspacePolicy) {
	try {
		const created = await createPolicyAsync(input);
		toast.success(t("policies.toast.created"));
		await navigateTo(
			wLink(created?.id ? `/policies/${created.id}` : "/policies"),
			{ replace: true },
		);
	} catch (error) {
		toast.error(t("policies.toast.createFailed"), {
			description: getErrorMessage(error, t("common.errors.tryAgain")),
		});
	}
}

async function handleUpdate(
	id: string,
	updates: UpdateWorkspacePolicy,
): Promise<boolean> {
	try {
		await updatePolicyAsync({ policyId: id, updates });
		toast.success(t("policies.toast.updated"));
		return true;
	} catch (error) {
		toast.error(t("policies.toast.updateFailed"), {
			description: getErrorMessage(error, t("common.errors.tryAgain")),
		});
		return false;
	}
}

function discard() {
	if (isNew.value) navigateTo(wLink("/policies"));
	else form.value?.reset();
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <HeaderSocket>
      <HeaderBreadcrumb
        :label="t('header.category.policies')"
        :steps="[
          { label: t('header.category.policies'), to: wLink('/policies') },
          {
            label: isNew
              ? t('policies.editor.newTitle')
              : (policy?.displayName ?? ''),
          },
        ]"
      />
      <HeaderTabs
        v-if="isReady"
        v-model="tab"
        :tabs="tabs"
        :label="t('header.category.policies')"
      />
    </HeaderSocket>
    <HeaderSocket v-if="isReady" end>
      <span
        v-if="isDerived"
        class="mr-1 text-xs text-muted-foreground"
        :title="t('policies.editor.derivedReadonly')"
      >
        {{ t("policies.editor.readOnly") }}
      </span>
      <span v-else-if="isDirty" class="mr-1 text-xs text-muted-foreground">
        {{ t("policies.editor.unsaved") }}
      </span>
      <Button
        v-if="isNew || isDirty"
        variant="ghost"
        size="sm"
        :disabled="isSaving"
        @click="discard"
      >
        {{ t("policies.editor.discard") }}
      </Button>
      <Button
        v-if="!isDerived"
        size="sm"
        :disabled="!canSubmit || isSaving"
        @click="form?.submit()"
      >
        <Loader2 v-if="isSaving" :size="14" class="animate-spin" />
        {{ isNew ? t("policies.editor.submit") : t("policies.editor.save") }}
      </Button>
    </HeaderSocket>

    <div v-if="!isNew && isPending" class="flex flex-1 items-center justify-center">
      <Loader2 :size="20" class="animate-spin text-muted-foreground" />
    </div>
    <!-- Only when nothing loaded: a failed background refresh keeps the
         loaded policy, and the editor with it. -->
    <EmptyState
      v-else-if="!isReady && error"
      class="flex-1"
      :icon="CircleAlert"
      :title="t('policies.toast.loadFailed')"
      :description="getErrorMessage(error, '')"
    >
      <Button as-child variant="outline" size="sm">
        <NuxtLink :to="wLink('/policies')">{{ t("policies.editor.backToPolicies") }}</NuxtLink>
      </Button>
    </EmptyState>
    <!-- A derived policy is read, not edited. -->
    <PolicyForm
      v-else-if="isReady"
      ref="form"
      :policy="policy ?? null"
      :tab="tab"
      :readonly="isDerived"
      :save="handleUpdate"
      @create="handleCreate"
    />
  </div>
</template>
