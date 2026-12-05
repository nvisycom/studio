<script setup lang="ts">
import { Button } from "#console/components/ui/button";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import AuthHeading from "@/components/auth/AuthHeading.vue";

const { t } = useI18n();

useHead({ title: () => t("auth.forgotPassword.title") });

definePageMeta({
	layout: "auth",
});

// Form state
const email = ref("");
const isLoading = ref(false);
const isSubmitted = ref(false);

async function handleForgotPassword(): Promise<void> {
	isLoading.value = true;

	try {
		// TODO: Implement actual forgot password logic
		await new Promise((resolve) => setTimeout(resolve, 1000));
		isSubmitted.value = true;
	} catch {
		// TODO: Handle error
	} finally {
		isLoading.value = false;
	}
}
</script>

<template>
  <div>

    <!-- Success State -->
    <template v-if="isSubmitted">
      <div class="mb-8 text-center">
        <h1 class="text-xl font-medium tracking-tight text-foreground">
          {{ t("auth.forgotPassword.successHeading") }}
        </h1>
        <p class="mt-2 text-sm leading-relaxed text-muted-foreground">
          {{ t("auth.forgotPassword.successSubtitlePrefix") }}<br />
          <span class="font-medium text-foreground">{{ email }}</span>
        </p>
      </div>

      <div class="space-y-3">
        <Button as-child class="h-11 w-full">
          <NuxtLink to="/auth/login"> {{ t("auth.forgotPassword.backToLogin") }} </NuxtLink>
        </Button>

        <p class="text-center text-xs text-muted-foreground">
          {{ t("auth.forgotPassword.didntReceive") }}
          <button
            @click="isSubmitted = false"
            class="font-medium text-foreground underline-offset-4 hover:underline"
          >
            {{ t("auth.forgotPassword.tryAgain") }}
          </button>
        </p>
      </div>
    </template>

    <!-- Form State -->
    <template v-else>
      <AuthHeading
        :title="t('auth.forgotPassword.heading')"
        :description="t('auth.forgotPassword.subtitle')"
      />

      <!-- Form -->
      <form @submit.prevent="handleForgotPassword" class="space-y-4">
        <div class="space-y-2">
          <Label for="email" required>{{ t("auth.shared.email") }}</Label>
          <Input
            id="email"
            name="email"
            v-model="email"
            type="email"
            :placeholder="t('auth.shared.emailPlaceholder')"
            class="h-11"
            required
            autocomplete="email"
          />
        </div>

        <Button type="submit" class="h-11 w-full" :disabled="isLoading">
          {{ isLoading ? t("auth.forgotPassword.submitting") : t("auth.forgotPassword.submit") }}
        </Button>
      </form>

      <!-- Login Link -->
      <p class="mt-10 text-center text-sm text-muted-foreground">
        {{ t("auth.forgotPassword.rememberPassword") }}
        <NuxtLink
          to="/auth/login"
          class="font-medium text-foreground underline-offset-4 hover:underline"
        >
          {{ t("auth.shared.signIn") }}
        </NuxtLink>
      </p>
    </template>
  </div>
</template>
