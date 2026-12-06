<script setup lang="ts">
import { Button } from "#console/components/ui/button";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import { Checkbox } from "#console/components/ui/checkbox";
import { PasswordInput } from "#console/components/shared";
import { USERNAME_PATTERN } from "#console/utils/naming";
import AuthHeading from "@/components/auth/AuthHeading.vue";
import AuthMethodPicker from "@/components/auth/AuthMethodPicker.vue";

const { t } = useI18n();
useHead({ title: () => t("auth.signup.title") });

definePageMeta({
	layout: "auth",
});

const { signupAsync, isSigningUp, signupError } = useAuth();

// Desktop external-browser sign-in: when the desktop app opened this page in the
// system browser, it passed a `redirect_uri` deep link. After sign-up we mint a
// native-app token and hand it back on that link instead of entering the app
// here. On the plain web there's no `redirect_uri` and this is inert.
const { tryDesktopHandoff } = useDesktopSignInReturn();

const username = ref("");
const email = ref("");
const password = ref("");
const agreeToTerms = ref<boolean | "indeterminate">(false);
const termsError = ref(false);

const usernameError = computed(() => {
	const value = username.value.trim();
	if (!value) return "";
	return USERNAME_PATTERN.test(value) ? "" : t("auth.signup.usernameError");
});

async function handleSignup(): Promise<void> {
	if (agreeToTerms.value !== true) {
		termsError.value = true;
		return;
	}
	termsError.value = false;

	if (usernameError.value) return;

	try {
		await signupAsync({
			username: username.value.trim(),
			emailAddress: email.value,
			password: password.value,
			rememberMe: true,
		});
	} catch {
		// A failed sign-up is surfaced via the mutation's error state.
		return;
	}
	// Desktop flow: hand the token back to the app and stop here (owns its own
	// error toast). Otherwise go where the flow was headed.
	if (await tryDesktopHandoff()) return;
	navigateTo(destination.value ?? "/");
}

// OIDC sign-up is the same flow as sign-in: the provider account either
// exists or is created.
const usernameInput = ref<InstanceType<typeof Input>>();
const {
	providers,
	emailChosen,
	showPicker,
	chooseEmail,
	destination,
	flowQuery,
	oidcPending,
	signInWith,
} = useAuthMethods(() =>
	(usernameInput.value?.$el as HTMLInputElement | undefined)?.focus(),
);
</script>

<template>
  <div>
    <AuthHeading :title="t('auth.signup.heading')" />

    <AuthMethodPicker
      v-if="showPicker"
      :providers="providers"
      :pending="oidcPending"
      @provider="signInWith"
      @email="chooseEmail"
    />

    <form v-else-if="emailChosen" class="space-y-4" @submit.prevent="handleSignup">
      <div class="space-y-2">
        <Label for="username">{{ t("auth.signup.username") }}</Label>
        <Input
          id="username"
          ref="usernameInput"
          v-model="username"
          name="username"
          data-testid="signup-username"
          type="text"
          :placeholder="t('auth.signup.usernamePlaceholder')"
          class="h-11"
          required
          autocapitalize="none"
          autocomplete="username"
          :aria-invalid="!!usernameError"
        />
        <p v-if="usernameError" class="text-sm text-destructive">
          {{ usernameError }}
        </p>
      </div>

      <div class="space-y-2">
        <Label for="email">{{ t("auth.shared.email") }}</Label>
        <Input
          id="email"
          v-model="email"
          name="email"
          data-testid="signup-email"
          type="email"
          class="h-11"
          required
          autocomplete="email"
        />
      </div>

      <div class="space-y-2">
        <Label for="password">{{ t("auth.shared.password") }}</Label>
        <PasswordInput
          id="password"
          v-model="password"
          name="password"
          data-testid="signup-password"
          input-class="h-11"
          required
          autocomplete="new-password"
        />
      </div>

      <div class="space-y-1">
        <div class="flex items-start gap-2">
          <Checkbox
            id="terms"
            v-model="agreeToTerms"
            data-testid="signup-terms"
            class="mt-0.5"
          />
          <Label
            for="terms"
            class="cursor-pointer text-sm leading-snug font-normal text-muted-foreground"
          >
            <span>
              {{ t("auth.signup.agreePrefix") }}
              <a
                href="https://nvisy.com/legal/terms-of-service"
                target="_blank"
                rel="noopener noreferrer"
                class="text-foreground underline-offset-4 hover:underline"
                >{{ t("auth.signup.terms") }}</a
              >
              {{ t("auth.signup.and") }}
              <a
                href="https://nvisy.com/legal/privacy-policy"
                target="_blank"
                rel="noopener noreferrer"
                class="text-foreground underline-offset-4 hover:underline"
                >{{ t("auth.signup.privacyPolicy") }}</a
              >
            </span>
          </Label>
        </div>
        <p v-if="termsError" class="pl-6 text-xs text-destructive">
          {{ t("auth.signup.termsError") }}
        </p>
      </div>

      <p v-if="signupError" role="alert" class="text-sm text-destructive">
        {{ signupError.message || t("auth.signup.genericError") }}
      </p>

      <Button
        type="submit"
        class="h-11 w-full"
        data-testid="signup-submit"
        :disabled="isSigningUp"
      >
        {{ isSigningUp ? t("auth.signup.submitting") : t("auth.signup.submit") }}
      </Button>

      <button
        v-if="providers.length"
        type="button"
        class="block w-full text-center text-sm text-muted-foreground transition-colors hover:text-foreground"
        @click="emailChosen = false"
      >
        {{ t("auth.shared.otherMethods") }}
      </button>
    </form>

    <p class="mt-10 text-center text-sm text-muted-foreground">
      {{ t("auth.signup.hasAccount") }}
      <NuxtLink
        :to="{ path: '/auth/login', query: flowQuery }"
        class="font-medium text-foreground underline-offset-4 hover:underline"
      >
        {{ t("auth.shared.signIn") }}
      </NuxtLink>
    </p>
  </div>
</template>
