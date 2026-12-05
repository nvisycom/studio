<script setup lang="ts">
import { Check, ChevronRight, Copy, Eye, EyeOff, Loader2 } from "@lucide/vue";
import CertificateFindings, {
	type CertificateFindingGroup,
} from "#console/components/pages/certificates/CertificateFindings.vue";
import CertificateStatus from "#console/components/pages/certificates/CertificateStatus.vue";
import { Button } from "#console/components/ui/button";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import AuthHeading from "@/components/auth/AuthHeading.vue";

/*
 * Public certificate verification: a recipient handed a redacted file and its
 * certificate checks the reference printed on it, with no account. A verified
 * certificate is shown as the in-app certificate's sheet, cut down to what the
 * public record holds: who issued it and when, the redacted file's SHA-256, and
 * what was withheld and left visible.
 */
definePageMeta({ layout: "auth", authWide: true });

const { t, locale } = useI18n();
const route = useRoute();

const routeReference = computed(() => {
	const raw = route.params.reference;
	return typeof raw === "string" ? raw : "";
});
const reference = computed(() =>
	normalizeCertificateReference(routeReference.value),
);

useHead({
	title: () => reference.value ?? t("certificates.verify.title"),
});

// The reference form: shown with no reference, or a malformed one in the URL.
const draft = ref(routeReference.value);
const draftError = ref(!!routeReference.value && !reference.value);
function submit() {
	const next = normalizeCertificateReference(draft.value);
	draftError.value = !next;
	if (next) navigateTo(`/verify/${next}`);
}

const { verification, isLoading, error, refresh } =
	useCertificateVerification(reference);

/** Where the certificate stands now, as its status row shows it. */
const state = computed(() =>
	verification.value
		? certificateState(verification.value.status, verification.value.approval)
		: null,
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

const groups = computed<CertificateFindingGroup[]>(() => {
	const v = verification.value;
	if (!v) return [];
	return [
		{
			key: "withheld",
			icon: EyeOff,
			title: t("certificates.withheld.title"),
			rows: certificateLabelRows(Object.entries(v.withheld)),
		},
		{
			key: "disclosed",
			icon: Eye,
			title: t("certificates.disclosed.title"),
			rows: certificateLabelRows(Object.entries(v.disclosed)),
		},
	];
});
const hasFindings = computed(() =>
	groups.value.some((group) => group.rows.length > 0),
);

const { copied, copy } = useCopyToClipboard();
</script>

<template>
  <div>
    <!-- No (or a malformed) reference: ask for one. -->
    <div v-if="!reference" class="mx-auto max-w-[22rem]">
      <AuthHeading
        :title="t('certificates.verify.title')"
        :description="t('certificates.verify.description')"
      />
      <form class="space-y-4" @submit.prevent="submit">
        <div class="space-y-2">
          <Label for="reference">{{ t("certificates.verify.input") }}</Label>
          <Input
            id="reference"
            v-model="draft"
            class="h-11 font-mono"
            :placeholder="t('certificates.verify.placeholder')"
            autocapitalize="characters"
            autocomplete="off"
            spellcheck="false"
            :aria-invalid="draftError"
            required
          />
          <p v-if="draftError" class="text-sm text-destructive">
            {{ t("certificates.verify.invalid") }}
          </p>
        </div>
        <Button type="submit" class="h-11 w-full">
          {{ t("certificates.verify.submit") }}
        </Button>
      </form>
    </div>

    <div
      v-else-if="isLoading"
      class="flex justify-center py-10 text-muted-foreground"
    >
      <Loader2 :size="20" class="animate-spin" />
    </div>

    <div v-else-if="error" class="mx-auto max-w-[22rem]">
      <AuthHeading :title="t('certificates.verify.failed')" />
      <Button variant="outline" class="h-11 w-full" @click="refresh()">
        {{ t("certificates.verify.retry") }}
      </Button>
    </div>

    <div v-else-if="verification === null" class="mx-auto max-w-[22rem]">
      <AuthHeading
        :title="t('certificates.verify.notFoundTitle')"
        :description="t('certificates.verify.notFoundDescription', { reference })"
      />
      <Button as-child variant="outline" class="h-11 w-full">
        <NuxtLink to="/verify">{{ t("certificates.verify.another") }}</NuxtLink>
      </Button>
    </div>

    <template v-else-if="verification">
      <article
        class="rounded-xl border border-border/60 bg-card px-6 py-8 text-left text-card-foreground shadow-xs sm:px-12 sm:py-12"
      >
        <nav class="flex items-center gap-1.5 text-sm text-muted-foreground">
          <span>{{ t("certificates.breadcrumb") }}</span>
          <ChevronRight :size="13" class="text-muted-foreground/60" />
          <span class="font-mono">{{ verification.reference }}</span>
        </nav>
        <h1 class="mt-2 text-3xl font-semibold tracking-tight text-foreground">
          {{ t("certificates.verify.verifiedTitle") }}
        </h1>

        <dl class="mt-8 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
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
              {{ dateFormat.format(new Date(verification.issuedAt)) }}
            </dd>
          </div>
          <div class="min-w-0">
            <dt class="text-sm text-muted-foreground">
              {{ t("certificates.issuer") }}
            </dt>
            <dd class="mt-1 truncate text-foreground">
              {{ verification.issuer }}
            </dd>
          </div>
        </dl>
        <p
          v-if="state && state.tone !== 'done'"
          class="mt-4 text-sm text-muted-foreground"
        >
          {{ t(`certificates.stateHint.${state.key}`) }}
        </p>

        <div class="mt-8 border-t border-border/60 pt-5 text-sm">
          <div class="flex items-center justify-between gap-4">
            <span class="text-muted-foreground">
              {{ t("certificates.fingerprints.output") }}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              class="size-7 shrink-0 text-muted-foreground"
              :aria-label="
                copied
                  ? t('certificates.copied')
                  : t('certificates.copy', { name: t('certificates.fingerprints.output') })
              "
              @click="copy(verification.outputSha256)"
            >
              <Check v-if="copied" :size="14" class="text-emerald-500" />
              <Copy v-else :size="14" />
            </Button>
          </div>
          <p class="mt-1 font-mono text-xs leading-5 break-all text-foreground">
            {{ verification.outputSha256 }}
          </p>
          <p class="mt-2 text-muted-foreground">
            {{ t("certificates.fingerprints.outputHint") }}
          </p>
        </div>

        <section class="mt-8">
          <h2 class="text-sm text-muted-foreground">
            {{ t("certificates.findings") }}
          </h2>
          <CertificateFindings
            v-if="hasFindings"
            class="mt-2"
            :groups="groups"
          />
          <p v-else class="mt-2 text-sm text-muted-foreground">
            {{ t("certificates.noFindings") }}
          </p>
        </section>
      </article>

      <p class="mt-6 text-center text-sm">
        <NuxtLink
          to="/verify"
          class="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          {{ t("certificates.verify.another") }}
        </NuxtLink>
      </p>
    </template>
  </div>
</template>
