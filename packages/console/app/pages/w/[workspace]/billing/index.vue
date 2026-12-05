<script setup lang="ts">
import { ArrowUpRight, Check } from "@lucide/vue";
import {
	SettingsPage,
	SettingsRow,
	SettingsSection,
} from "#console/components/pages/settings";
import { Button } from "#console/components/ui/button";
import { Badge } from "#console/components/ui/badge";
import { Switch } from "#console/components/ui/switch";

const { t } = useI18n();

useHead({ title: () => t("billing.title") });

definePageMeta({
	pageCategory: "header.category.billing",
});

// Current plan
const currentPlan = ref("free");

// Plans data. Display strings are stored as i18n keys and resolved via t() in
// the template so the array stays declarative.
const plans = [
	{
		id: "free",
		nameKey: "billing.plans.free.name",
		price: 0,
		descriptionKey: "billing.plans.free.description",
		featureKeys: [
			"billing.plans.free.features.teamMembers",
			"billing.plans.free.features.documents",
			"billing.plans.free.features.storage",
			"billing.plans.free.features.analytics",
			"billing.plans.free.features.support",
		],
		ctaKey: "billing.plans.free.cta",
		popular: false,
	},
	{
		id: "pro",
		nameKey: "billing.plans.pro.name",
		price: 49,
		descriptionKey: "billing.plans.pro.description",
		featureKeys: [
			"billing.plans.pro.features.teamMembers",
			"billing.plans.pro.features.documents",
			"billing.plans.pro.features.storage",
			"billing.plans.pro.features.analytics",
			"billing.plans.pro.features.support",
			"billing.plans.pro.features.apiAccess",
			"billing.plans.pro.features.integrations",
		],
		ctaKey: "billing.plans.pro.cta",
		popular: true,
	},
	{
		id: "enterprise",
		nameKey: "billing.plans.enterprise.name",
		price: null,
		descriptionKey: "billing.plans.enterprise.description",
		featureKeys: [
			"billing.plans.enterprise.features.teamMembers",
			"billing.plans.enterprise.features.documents",
			"billing.plans.enterprise.features.storage",
			"billing.plans.enterprise.features.analytics",
			"billing.plans.enterprise.features.support",
			"billing.plans.enterprise.features.sso",
			"billing.plans.enterprise.features.contracts",
			"billing.plans.enterprise.features.sla",
		],
		ctaKey: "billing.plans.enterprise.cta",
		popular: false,
	},
];

// Add-ons data. Display strings are stored as i18n keys and resolved via t().
const addons = ref([
	{
		id: "webhooks",
		nameKey: "billing.addons.webhooks.name",
		descriptionKey: "billing.addons.webhooks.description",
		price: 19,
		enabled: false,
		alpha: false,
		docUrl: "https://docs.nvisy.com/webhooks",
		docLabelKey: "billing.addons.webhooks.docLabel",
	},
	{
		id: "ai-insights",
		nameKey: "billing.addons.aiInsights.name",
		descriptionKey: "billing.addons.aiInsights.description",
		price: 29,
		enabled: false,
		alpha: true,
		docUrl: "https://docs.nvisy.com/ai-insights",
		docLabelKey: "billing.addons.aiInsights.docLabel",
	},
	{
		id: "on-premise",
		nameKey: "billing.addons.onPremise.name",
		descriptionKey: "billing.addons.onPremise.description",
		price: 99,
		enabled: false,
		alpha: true,
		docUrl: "https://docs.nvisy.com/on-premise",
		docLabelKey: "billing.addons.onPremise.docLabel",
	},
]);

function selectPlan(planId: string) {
	if (planId === "enterprise") {
		// Open contact sales
		window.open("https://nvisy.com/contact", "_blank", "noopener,noreferrer");
	} else if (planId !== currentPlan.value) {
		// TODO: Handle plan upgrade/downgrade
	}
}
</script>

<template>
  <SettingsPage
    :title="t('billing.title')"
    :description="t('billing.headings.plansSubtitle')"
    wide
  >
    <!-- Plans side by side in one box: each its name, price, what's in
           it, and the way to it. -->
      <section>
        <h2 class="mb-2.5 text-[13px] font-medium text-foreground">
          {{ t("billing.headings.plansTitle") }}
        </h2>
        <div
          class="grid overflow-hidden rounded-lg border border-border/60 md:grid-cols-3 [&>*]:border-border/60 max-md:[&>*:not(:last-child)]:border-b md:[&>*:not(:last-child)]:border-r"
        >
          <div
            v-for="plan in plans"
            :key="plan.id"
            class="flex flex-col p-4 text-[13px]"
            :class="currentPlan === plan.id && 'bg-muted/30'"
          >
            <div class="flex items-center gap-2">
              <span class="font-medium text-foreground">{{ t(plan.nameKey) }}</span>
              <Badge v-if="currentPlan === plan.id">
                {{ t("billing.cta.currentPlan") }}
              </Badge>
              <Badge v-else-if="plan.popular">
                {{ t("billing.badges.mostPopular") }}
              </Badge>
            </div>
            <p class="mt-0.5 text-muted-foreground">{{ t(plan.descriptionKey) }}</p>
            <p class="mt-4 text-foreground">
              <template v-if="plan.price !== null">
                <span class="text-xl font-semibold tracking-tight">${{ plan.price }}</span>
                <span class="ml-1 text-muted-foreground">{{ t("billing.price.perMonth") }}</span>
              </template>
              <span v-else class="text-xl font-semibold tracking-tight">
                {{ t("billing.price.custom") }}
              </span>
            </p>
            <ul class="mt-4 flex-1 space-y-1.5">
              <li
                v-for="featureKey in plan.featureKeys"
                :key="featureKey"
                class="flex items-start gap-2 text-muted-foreground"
              >
                <Check :size="13" class="mt-0.5 shrink-0 text-muted-foreground/70" />
                {{ t(featureKey) }}
              </li>
            </ul>
            <Button
              v-if="currentPlan !== plan.id"
              class="mt-5 self-start"
              size="sm"
              :variant="plan.popular ? 'default' : 'outline'"
              @click="selectPlan(plan.id)"
            >
              {{ t(plan.ctaKey) }}
            </Button>
          </div>
        </div>
      </section>

      <!-- Add-ons: one row each, its price and a switch. -->
      <SettingsSection
        :title="t('billing.headings.addonsTitle')"
        :description="t('billing.headings.addonsSubtitle')"
      >
        <SettingsRow v-for="addon in addons" :key="addon.id">
          <template #label>
            {{ t(addon.nameKey) }}
            <Badge v-if="addon.alpha" variant="secondary">
              {{ t("billing.badges.alpha") }}
            </Badge>
          </template>
          <template #description>
            {{ t(addon.descriptionKey) }}
            <a
              :href="addon.docUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="ml-1 inline-flex items-center gap-0.5 text-xs hover:text-foreground"
            >
              {{ t(addon.docLabelKey) }}
              <ArrowUpRight :size="12" aria-hidden="true" />
            </a>
          </template>
          <span class="flex items-center gap-4">
            <span class="text-muted-foreground tabular-nums">
              ${{ addon.price }}{{ t("billing.price.perMonth") }}
            </span>
            <Switch v-model="addon.enabled" :aria-label="t(addon.nameKey)" />
          </span>
        </SettingsRow>
        <template #hint>
          {{ t("billing.footer.stripeNote") }}
          <a
            href="https://nvisy.com/pricing"
            target="_blank"
            rel="noopener noreferrer"
            class="text-foreground underline-offset-4 hover:underline"
          >
            {{ t("billing.footer.pricingLink") }}
          </a>
        </template>
      </SettingsSection>
  </SettingsPage>
</template>
