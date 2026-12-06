<script setup lang="ts">
import {
	AlertTriangle,
	BadgeCheck,
	Check,
	Copy,
	Download,
	Eye,
	EyeOff,
	FileX,
	Link2,
	ListChecks,
	Loader2,
	ScanSearch,
	ShieldCheck,
	Upload,
} from "@lucide/vue";
import type { PolicyRecord } from "@nvisy/sdk/datatypes";
import type { Component } from "vue";
import { toast } from "vue-sonner";
import { EntityAvatar } from "#console/components/avatar";
import {
	type CertificateFindingGroup,
	CertificateFindings,
	CertificateQr,
	CertificateStatus,
} from "#console/components/pages/certificates";
import {
	type BreadcrumbStep,
	HeaderBreadcrumb,
	HeaderSocket,
} from "#console/components/layout/header";
import {
	EmptyState,
	RecordLayout,
	LoadingState,
} from "#console/components/shared";
import { Button } from "#console/components/ui/button";
import { personLabel } from "#console/utils/naming";

/*
 * A redaction's certificate as a record: the document, the files it read and
 * wrote by digest, the findings it withheld and left visible, and what happened
 * to the file; beside them, its details and the way to verify it. The QR code
 * and link point at the public verify page.
 *
 * The activity is the server's, as the PDF prints it: the upload and the
 * detection, each reviewer's decisions, the redaction, and each approval.
 */
const { t, locale } = useI18n();
const { wLink } = useWorkspaceLink();
const { resolveAvatarUrl } = useAvatarUrl();
useServerOnlyPage();

const route = useRoute();
const redactionId = computed(() => route.params.redaction as string);

const { certificate, isLoading, error, refresh, downloadPdf } =
	useRedactionCertificate(redactionId);

useHead({ title: () => t("certificates.title") });

const doc = computed(() => certificate.value?.certificate);
const redaction = computed(() => doc.value?.redaction);
const consoleOrigin = useConsoleOrigin();
const verifyUrl = computed(() =>
	certificate.value && consoleOrigin.origin.value
		? certificateVerifyUrl(
				consoleOrigin.origin.value,
				certificate.value.reference,
			)
		: null,
);

function account(id: string) {
	return certificate.value?.accounts.find((a) => a.id === id);
}
function accountName(id: string): string {
	const found = account(id);
	return found ? personLabel(found) : id;
}

/** A policy digest, shortened. */
function shortDigest(digest: string): string {
	return `${digest.slice(0, 16)}…`;
}

// The workspace's derived policies: those minted from the labels a detection
// was started with, named by a content hash that says nothing to a reader.
const { policies } = usePolicies();
const derivedIds = computed(
	() =>
		new Set(
			(policies.value ?? [])
				.filter((p) => p.kind === "derived")
				.map((p) => p.id),
		),
);

/**
 * A policy's name to show: a derived one as such, any other by the name the
 * certificate recorded.
 */
function policyName(policy: PolicyRecord): string {
	return derivedIds.value.has(policy.id)
		? t("certificates.derivedPolicy")
		: policy.name;
}

const dateFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, {
			day: "numeric",
			month: "short",
			year: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		}),
);
const activityFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, {
			day: "numeric",
			month: "short",
			hour: "2-digit",
			minute: "2-digit",
		}),
);

interface ActivityItem {
	key: string;
	at: Date;
	name: string;
	/** The i18n key under `certificates.activity`. */
	action: string;
	icon: Component;
	count?: number;
}

const ACTIVITY_ICONS: Record<string, Component> = {
	uploaded: Upload,
	detected: ScanSearch,
	reviewed: ListChecks,
	redacted: ShieldCheck,
	approved: BadgeCheck,
};

/** What happened to the file, oldest first, as the server records it. */
const activity = computed<ActivityItem[]>(() =>
	(certificate.value?.activity ?? []).map((entry, index) => ({
		key: `${entry.kind}-${index}`,
		at: new Date(entry.at),
		name: accountName(entry.by),
		action: entry.kind,
		icon: ACTIVITY_ICONS[entry.kind] ?? ShieldCheck,
		count: "findings" in entry ? entry.findings : undefined,
	})),
);

/** Where the certificate stands now, as its status row shows it. */
const state = computed(() =>
	certificate.value
		? certificateState(certificate.value.status, certificate.value.approval)
		: null,
);

/** The findings table's groups; one with no rows isn't shown. */
const groups = computed<CertificateFindingGroup[]>(() => {
	const r = redaction.value;
	if (!r) return [];
	const stripped = new Map<string, number>();
	for (const item of r.stripped)
		stripped.set(item.kind, (stripped.get(item.kind) ?? 0) + item.count);
	return [
		{
			key: "withheld",
			icon: EyeOff,
			title: t("certificates.withheld.title"),
			rows: certificateLabelRows(countLabels(r.withheld)),
		},
		{
			key: "disclosed",
			icon: Eye,
			title: t("certificates.disclosed.title"),
			rows: certificateLabelRows(countLabels(r.disclosed)),
		},
		{
			key: "stripped",
			icon: FileX,
			title: t("certificates.stripped.title"),
			rows: [...stripped].map(([kind, count]) => ({
				key: kind,
				label: t(`certificates.stripped.kind.${kind}`),
				count,
			})),
		},
	];
});

function countLabels(findings: { label: string }[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const finding of findings)
		counts.set(finding.label, (counts.get(finding.label) ?? 0) + 1);
	return counts;
}

const { copied: linkCopied, copy } = useCopyToClipboard();
function copyLink() {
	if (verifyUrl.value) copy(verifyUrl.value);
}
// Each digest has its own copy button, so each its own copied state.
const sealedCopy = useCopyToClipboard();
const outputCopy = useCopyToClipboard();

const breadcrumb = computed<BreadcrumbStep[]>(() => [
	{ label: t("sidebar.documents"), to: wLink("/documents") },
	...(doc.value ? [{ label: doc.value.document.name }] : []),
	...(certificate.value
		? [{ label: certificate.value.reference, mono: true }]
		: []),
]);

const withheldCount = computed(() => redaction.value?.withheld.length ?? 0);

const isDownloading = ref(false);
async function download() {
	if (!certificate.value) return;
	isDownloading.value = true;
	try {
		await downloadPdf(`${certificate.value.reference}.pdf`);
	} catch {
		toast.error(t("certificates.downloadFailed"));
	} finally {
		isDownloading.value = false;
	}
}
</script>

<template>
  <div class="flex min-h-full flex-col">
    <!-- Header: where the certificate sits, then copy its link and download it. -->
    <HeaderSocket>
      <HeaderBreadcrumb :label="t('certificates.breadcrumb')" :steps="breadcrumb" />
      <div v-if="certificate" class="ml-auto flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          class="size-7 text-muted-foreground"
          :aria-label="t('certificates.copyLink')"
          :title="t('certificates.copyLink')"
          :disabled="!verifyUrl"
          @click="copyLink"
        >
          <Check v-if="linkCopied" :size="15" class="text-emerald-500" />
          <Link2 v-else :size="15" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="isDownloading"
          @click="download"
        >
          <Loader2 v-if="isDownloading" :size="14" class="animate-spin" />
          <Download v-else :size="14" />
          {{ t("certificates.downloadPdf") }}
        </Button>
      </div>
    </HeaderSocket>

    <LoadingState v-if="isLoading" class="flex-1" />

    <EmptyState
      v-else-if="error || !certificate || !doc || !redaction"
      class="flex-1"
      :icon="AlertTriangle"
      :title="t('common.errors.loadFailed')"
      :description="getErrorMessage(error, t('common.errors.tryAgain'))"
    >
      <Button variant="outline" size="sm" @click="refresh()">
        {{ t("error.actions.retry") }}
      </Button>
    </EmptyState>

    <RecordLayout v-else :aside-label="t('certificates.details')">
          <span
            class="flex size-7 items-center justify-center rounded-md border border-border/60 bg-muted/50 text-signal"
            aria-hidden="true"
          >
            <ShieldCheck :size="16" />
          </span>
          <h1 class="mt-3.5 truncate text-[1.375rem] font-semibold tracking-tight text-foreground">
            {{ doc.document.name }}
          </h1>
          <p class="mt-1.5 text-sm text-muted-foreground">
            {{ t("certificates.summary", withheldCount) }}
          </p>

          <h2 class="mt-9 mb-2.5 text-[13px] font-medium text-foreground">
            {{ t("certificates.files") }}
          </h2>
          <div class="rounded-lg border border-border/60 text-[13px]">
            <div
              v-for="(file, index) in [
                { key: 'sealed', label: t('certificates.fingerprints.sealed'), digest: doc.document.sealed, copier: sealedCopy },
                { key: 'output', label: t('certificates.fingerprints.output'), digest: doc.document.output, copier: outputCopy },
              ]"
              :key="file.key"
              class="grid min-h-10 grid-cols-[8.75rem_minmax(0,1fr)_1.75rem] items-center gap-3 py-1.5 pr-2 pl-3"
              :class="{ 'border-t border-border/60': index > 0 }"
            >
              <span class="text-muted-foreground">{{ file.label }}</span>
              <span class="font-mono text-[11.5px] break-all text-foreground">
                {{ file.digest }}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                class="size-7 text-muted-foreground"
                :aria-label="t('certificates.copy', { name: file.label })"
                @click="file.copier.copy(file.digest)"
              >
                <Check v-if="file.copier.copied.value" :size="14" class="text-emerald-500" />
                <Copy v-else :size="14" />
              </Button>
            </div>
          </div>
          <p class="mt-2 text-xs text-muted-foreground">
            {{ t("certificates.fingerprints.sealedNote") }}
          </p>

          <h2 class="mt-9 mb-2.5 text-[13px] font-medium text-foreground">
            {{ t("certificates.findings") }}
          </h2>
          <div
            v-if="groups.some((group) => group.rows.length)"
            class="overflow-hidden rounded-lg border border-border/60 [&_tr:last-child]:border-b-0"
          >
            <CertificateFindings :groups="groups" />
          </div>
          <p v-else class="text-sm text-muted-foreground">
            {{ t("certificates.noFindings") }}
          </p>

          <h2 class="mt-9 mb-3 text-[13px] font-medium text-foreground">
            {{ t("certificates.activity.title") }}
          </h2>
          <ol class="flex flex-col gap-3.5 text-[13px]">
            <li
              v-for="item in activity"
              :key="item.key"
              class="flex items-center gap-2.5 text-muted-foreground"
            >
              <component
                :is="item.icon"
                :size="15"
                class="shrink-0"
                :class="{
                  'text-signal': item.action === 'redacted',
                  'text-emerald-600 dark:text-emerald-400': item.action === 'approved',
                }"
              />
              <i18n-t
                :keypath="`certificates.activity.${item.action}`"
                :plural="item.count"
                tag="span"
                class="min-w-0"
              >
                <template #name>
                  <span class="font-medium text-foreground">{{ item.name }}</span>
                </template>
                <template #count>{{ item.count }}</template>
              </i18n-t>
              <time :datetime="item.at.toISOString()" class="shrink-0 whitespace-nowrap">
                {{ activityFormat.format(item.at) }}
              </time>
            </li>
          </ol>

      <template #aside>
        <h2 class="mb-3 text-xs font-medium text-muted-foreground">
          {{ t("certificates.details") }}
        </h2>
        <dl class="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-2 gap-y-3">
          <dt class="text-muted-foreground">{{ t("certificates.status") }}</dt>
          <dd v-if="state">
            <CertificateStatus
              :label="t(`certificates.state.${state.key}`)"
              :tone="state.tone"
            />
          </dd>
          <dt class="text-muted-foreground">{{ t("certificates.reference") }}</dt>
          <dd class="font-mono text-xs">{{ certificate.reference }}</dd>
          <dt class="text-muted-foreground">{{ t("certificates.issued") }}</dt>
          <dd>{{ dateFormat.format(new Date(doc.issued_at)) }}</dd>
          <dt class="text-muted-foreground">{{ t("certificates.redactedBy") }}</dt>
          <dd class="flex min-w-0 items-center gap-1.5">
            <EntityAvatar
              :name="accountName(doc.redacted_by)"
              :src="resolveAvatarUrl(account(doc.redacted_by)?.avatarUrl)"
              size="xs"
              class="shrink-0"
            />
            <span class="truncate">{{ accountName(doc.redacted_by) }}</span>
          </dd>
          <dt class="self-start text-muted-foreground">{{ t("certificates.policy") }}</dt>
          <dd class="flex min-w-0 flex-col gap-1">
            <span
              v-for="policy in doc.policies"
              :key="policy.id"
              class="flex min-w-0 flex-col"
            >
              <span class="truncate" :title="policy.name">{{ policyName(policy) }}</span>
              <span class="font-mono text-[11.5px] text-muted-foreground" :title="policy.digest">
                {{ shortDigest(policy.digest) }}
              </span>
            </span>
          </dd>
        </dl>
        <p
          v-if="state && state.tone !== 'done'"
          class="mt-3 text-xs text-muted-foreground"
        >
          {{ t(`certificates.stateHint.${state.key}`) }}
        </p>

        <div class="my-5 h-px bg-border/60" />
        <h2 class="mb-2.5 text-xs font-medium text-muted-foreground">
          {{ t("certificates.verification") }}
        </h2>
        <template v-if="verifyUrl">
          <a :href="verifyUrl" target="_blank" rel="noopener" class="block w-fit text-foreground">
            <CertificateQr :value="verifyUrl" :size="96" :label="t('certificates.qr')" />
          </a>
          <a
            :href="verifyUrl"
            target="_blank"
            rel="noopener"
            class="mt-2.5 block text-xs break-all text-signal underline-offset-4 hover:underline"
          >
            {{ verifyUrl.replace(/^https?:\/\//, "") }}
          </a>
        </template>
        <p class="mt-1.5 text-xs text-muted-foreground">
          {{ t("certificates.verifyHint") }}
        </p>
      </template>
    </RecordLayout>
  </div>
</template>
