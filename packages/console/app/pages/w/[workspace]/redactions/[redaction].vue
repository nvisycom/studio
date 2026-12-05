<script setup lang="ts">
import {
	Check,
	ChevronRight,
	Download,
	Eye,
	EyeOff,
	FileX,
	Link2,
	Loader2,
	ShieldCheck,
} from "@lucide/vue";
import { toast } from "vue-sonner";
import { NvisyLogo } from "#console/components/brand";
import CertificateFindings, {
	type CertificateFindingGroup,
} from "#console/components/pages/certificates/CertificateFindings.vue";
import { HeaderSocket } from "#console/components/layout/header";
import CertificateQr from "#console/components/pages/certificates/CertificateQr.vue";
import CertificateStatus from "#console/components/pages/certificates/CertificateStatus.vue";
import { EmptyState } from "#console/components/shared";
import { Button } from "#console/components/ui/button";
import { personLabel } from "#console/utils/naming";

/*
 * A redaction's certificate, laid out as the PDF the recipient is handed: the
 * document and its reference, who redacted it and under which policy, the files
 * by digest, the activity that led to it, and the findings it withheld and left
 * visible. The QR code and link point at the public verify page.
 *
 * The activity is the server's, as the PDF prints it: the upload and the
 * detection, each reviewer's decisions, the redaction, and each approval.
 */
const { t, locale } = useI18n();
useServerOnlyPage();

const route = useRoute();
const redactionId = computed(() => route.params.redaction as string);

const { certificate, isLoading, error, downloadPdf } =
	useRedactionCertificate(redactionId);

useHead({ title: () => t("certificates.title") });

const doc = computed(() => certificate.value?.certificate);
const redaction = computed(() => doc.value?.redaction);
const consoleOrigin = useConsoleOrigin();
const verifyUrl = computed(() =>
	certificate.value
		? certificateVerifyUrl(consoleOrigin.value, certificate.value.reference)
		: "",
);

function accountName(id: string): string {
	const found = certificate.value?.accounts.find((a) => a.id === id);
	return found ? personLabel(found) : id;
}

/** A policy digest, shortened the way the PDF prints it. */
function shortDigest(digest: string): string {
	return digest.slice(0, 24);
}
// The policy column per finding: a certificate doesn't say which policy
// withheld each finding, so it's only shown when one policy ran.
const soloPolicy = computed(() =>
	doc.value?.policies.length === 1
		? shortDigest(doc.value.policies[0]!.digest)
		: "",
);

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
const dayFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, { day: "numeric", month: "short" }),
);
const timeFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, {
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
	count?: number;
}

/** What happened to the file, oldest first, as the server records it. */
const activity = computed<ActivityItem[]>(() =>
	(certificate.value?.activity ?? []).map((entry, index) => ({
		key: `${entry.kind}-${index}`,
		at: new Date(entry.at),
		name: accountName(entry.by),
		action: entry.kind,
		count: "findings" in entry ? entry.findings : undefined,
	})),
);

/** Where the certificate stands now, as its status row shows it. */
const state = computed(() =>
	certificate.value
		? certificateState(certificate.value.status, certificate.value.approval)
		: null,
);

/** Whether an activity row starts a new day, so its date is printed. */
function startsDay(index: number): boolean {
	const items = activity.value;
	if (index === 0) return true;
	return (
		dayFormat.value.format(items[index]!.at) !==
		dayFormat.value.format(items[index - 1]!.at)
	);
}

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
			aside: soloPolicy.value,
		},
		{
			key: "disclosed",
			icon: Eye,
			title: t("certificates.disclosed.title"),
			rows: certificateLabelRows(countLabels(r.disclosed)),
			aside: soloPolicy.value,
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
  <div class="mx-auto flex w-full max-w-4xl flex-col gap-4 p-6">
    <!-- The page's actions sit in the app header, as a viewer's toolbar, so the
         sheet stands on its own like the PDF. -->
    <HeaderSocket v-if="certificate">
      <div class="ml-auto flex gap-2">
        <Button variant="outline" size="sm" @click="copyLink">
          <Check v-if="linkCopied" :size="15" class="text-emerald-500" />
          <Link2 v-else :size="15" />
          {{ t("certificates.copyLink") }}
        </Button>
        <Button size="sm" :disabled="isDownloading" @click="download">
          <Loader2 v-if="isDownloading" :size="15" class="animate-spin" />
          <Download v-else :size="15" />
          {{ t("certificates.downloadPdf") }}
        </Button>
      </div>
    </HeaderSocket>

    <div
      v-if="isLoading"
      class="flex justify-center py-16 text-muted-foreground"
    >
      <Loader2 :size="20" class="animate-spin" />
    </div>

    <EmptyState
      v-else-if="error || !certificate || !doc || !redaction"
      :icon="ShieldCheck"
      :title="t('certificates.loadFailed')"
    />

    <!-- The sheet: the PDF's page, on the app's ground. -->
    <article
      v-else
      class="rounded-xl border border-border/60 bg-card px-6 py-8 text-card-foreground shadow-xs sm:px-12 sm:py-12"
    >
      <header class="flex items-start justify-between gap-6">
        <div class="min-w-0">
          <nav class="flex items-center gap-1.5 text-sm text-muted-foreground">
            <span
              class="flex size-5 items-center justify-center rounded bg-foreground text-background"
            >
              <NvisyLogo :size="16" />
            </span>
            <span>{{ t("certificates.breadcrumb") }}</span>
            <ChevronRight :size="13" class="text-muted-foreground/60" />
            <span class="font-mono">{{ certificate.reference }}</span>
          </nav>
          <h1
            class="mt-2 truncate text-3xl font-semibold tracking-tight text-foreground"
          >
            {{ doc.document.name }}
          </h1>
        </div>
        <a
          :href="verifyUrl"
          target="_blank"
          rel="noopener"
          class="hidden shrink-0 text-foreground sm:block"
        >
          <CertificateQr :value="verifyUrl" :label="t('certificates.qr')" />
        </a>
      </header>

      <dl class="mt-8 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
        <div>
          <dt class="text-sm text-muted-foreground">
            {{ t("certificates.status") }}
          </dt>
          <dd v-if="state" class="mt-1 text-foreground">
            <CertificateStatus
              :label="t(`certificates.state.${state.key}`)"
              :tone="state.tone"
            />
          </dd>
        </div>
        <div>
          <dt class="text-sm text-muted-foreground">
            {{ t("certificates.issued") }}
          </dt>
          <dd class="mt-1 text-foreground">
            {{ dateFormat.format(new Date(doc.issued_at)) }}
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-sm text-muted-foreground">
            {{ t("certificates.redactedBy") }}
          </dt>
          <dd class="mt-1 truncate text-foreground">
            {{ accountName(doc.redacted_by) }}
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-sm text-muted-foreground">
            {{ t("certificates.policy") }}
          </dt>
          <dd
            v-for="policy in doc.policies"
            :key="policy.id"
            class="mt-1 truncate text-foreground"
            :title="policy.name"
          >
            {{ shortDigest(policy.digest) }}
          </dd>
        </div>
      </dl>
      <p
        v-if="state && state.tone !== 'done'"
        class="mt-4 text-sm text-muted-foreground"
      >
        {{ t(`certificates.stateHint.${state.key}`) }}
      </p>

      <dl
        class="mt-8 grid grid-cols-1 gap-x-8 gap-y-1 border-t border-border/60 pt-5 text-sm sm:grid-cols-[auto_1fr]"
      >
        <dt class="text-muted-foreground">
          {{ t("certificates.fingerprints.sealed") }}
        </dt>
        <dd class="font-mono text-xs leading-5 break-all text-foreground sm:text-right">
          {{ doc.document.sealed }}
        </dd>
        <dt class="mt-2 text-muted-foreground sm:mt-0">
          {{ t("certificates.fingerprints.output") }}
        </dt>
        <dd class="font-mono text-xs leading-5 break-all text-foreground sm:text-right">
          {{ doc.document.output }}
        </dd>
      </dl>
      <p class="mt-2 text-sm text-muted-foreground">
        {{ t("certificates.fingerprints.sealedNote") }}
      </p>

      <section class="mt-8">
        <h2 class="text-sm text-muted-foreground">
          {{ t("certificates.activity.title") }}
        </h2>
        <ol class="mt-2">
          <li
            v-for="(item, index) in activity"
            :key="item.key"
            class="grid grid-cols-[3.25rem_4.25rem_1rem_1fr] items-baseline gap-x-2 py-1 text-sm"
          >
            <span class="text-muted-foreground">
              {{ startsDay(index) ? dayFormat.format(item.at) : "" }}
            </span>
            <time
              :datetime="item.at.toISOString()"
              class="text-right whitespace-nowrap tabular-nums text-muted-foreground"
            >
              {{ timeFormat.format(item.at) }}
            </time>
            <span class="relative flex h-full justify-center" aria-hidden="true">
              <span
                v-if="index < activity.length - 1"
                class="absolute top-3 -bottom-3 w-px bg-border"
              />
              <span
                class="relative mt-1.5 size-1.5 rounded-full"
                :class="
                  index === activity.length - 1
                    ? 'bg-foreground'
                    : 'bg-muted-foreground/50'
                "
              />
            </span>
            <i18n-t
              :keypath="`certificates.activity.${item.action}`"
              :plural="item.count"
              tag="span"
              class="text-muted-foreground"
            >
              <template #name>
                <span class="text-foreground">{{ item.name }}</span>
              </template>
              <template #count>{{ item.count }}</template>
            </i18n-t>
          </li>
        </ol>
      </section>

      <section class="mt-8">
        <div class="flex items-baseline justify-between gap-4">
          <h2 class="text-sm text-muted-foreground">
            {{ t("certificates.findings") }}
          </h2>
          <a
            :href="verifyUrl"
            target="_blank"
            rel="noopener"
            class="truncate text-sm text-indigo-500 underline-offset-4 hover:underline dark:text-indigo-400"
          >
            {{ verifyUrl.replace(/^https?:\/\//, "") }}
          </a>
        </div>
        <CertificateFindings class="mt-2" :groups="groups" />
      </section>
    </article>
  </div>
</template>
