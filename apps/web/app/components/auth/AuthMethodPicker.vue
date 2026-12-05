<script setup lang="ts">
import { Loader2 } from "@lucide/vue";
import type { IdentityProvider } from "@nvisy/sdk/datatypes";
import { Button } from "#console/components/ui/button";
import { OIDC_BRANDS } from "~/utils/oidcBrands";

/**
 * The first step of signing in or up: one full-width button per OIDC provider
 * the server offers, then email. Every method has the same weight: none is
 * recommended over another.
 */
const props = defineProps<{
	/** The providers the server offers; one without a brand is skipped. */
	providers: IdentityProvider[];
	/** The provider whose redirect is in flight, which disables the rest. */
	pending: IdentityProvider | null;
}>();

const emit = defineEmits<{
	provider: [provider: IdentityProvider];
	email: [];
}>();

const { t } = useI18n();

const branded = computed(() =>
	props.providers.flatMap((provider) => {
		const brand = OIDC_BRANDS[provider];
		return brand ? [{ provider, ...brand }] : [];
	}),
);
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <Button
      v-for="option in branded"
      :key="option.provider"
      type="button"
      variant="outline"
      class="h-11 w-full gap-2.5"
      :disabled="pending !== null"
      @click="emit('provider', option.provider)"
    >
      <Loader2 v-if="pending === option.provider" class="size-4 animate-spin" />
      <img v-else :src="option.logo" alt="" class="size-4" />
      {{ t("auth.shared.continueWith", { provider: t(option.labelKey) }) }}
    </Button>
    <Button
      type="button"
      variant="outline"
      class="h-11 w-full gap-2.5"
      data-testid="auth-continue-email"
      :disabled="pending !== null"
      @click="emit('email')"
    >
      {{ t("auth.shared.continueWithEmail") }}
    </Button>
  </div>
</template>
