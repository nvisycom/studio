<script setup lang="ts">
import { Eye, EyeOff } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import { Checkbox } from "#console/components/ui/checkbox";
import type { IdentityProvider } from "@nvisy/sdk/datatypes";
import { toast } from "vue-sonner";
import AuthHeading from "@/components/auth/AuthHeading.vue";
import AuthMethodPicker from "@/components/auth/AuthMethodPicker.vue";
import { OIDC_BRANDS } from "~/utils/oidcBrands";

const { t } = useI18n();
useHead({ title: () => t("auth.signup.title") });

definePageMeta({
	layout: "auth",
});

const { signupAsync, isSigningUp, signupError, startOidcSignIn } = useAuth();

// Desktop external-browser sign-in: when the desktop app opened this page in the
// system browser, it passed a `redirect_uri` deep link. After sign-up we mint a
// native-app token and hand it back on that link instead of entering the app
// here. On the plain web there's no `redirect_uri` and this is inert.
const { callbackFromRoute, tryDesktopHandoff } = useDesktopSignInReturn();

// Form state
const username = ref("");
const email = ref("");
const password = ref("");
const agreeToTerms = ref<boolean | "indeterminate">(false);
const showPassword = ref(false);
const termsError = ref(false);

// Username: lowercase alphanumeric with single internal dashes.
const USERNAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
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
	// error toast). Otherwise enter the app.
	if (await tryDesktopHandoff()) return;
	navigateTo("/");
}

// OIDC sign-up is the same flow as sign-in (the provider account either exists
// or is created). Return to the login page, which owns the `?signin=` return
// handler.
const oidcPending = ref<IdentityProvider | null>(null);

async function handleOidcSignIn(provider: IdentityProvider): Promise<void> {
	oidcPending.value = provider;
	try {
		const returnUrl = new URL("/auth/login", window.location.origin);
		// Carry the desktop deep link through the OIDC round-trip so the login
		// page's return handler can mint and hand off the token.
		const callback = callbackFromRoute();
		if (callback) returnUrl.searchParams.set("redirect_uri", callback);
		const { authorizeUrl } = await startOidcSignIn(
			provider,
			returnUrl.toString(),
		);
		window.location.href = authorizeUrl;
	} catch {
		oidcPending.value = null;
		toast.error(t("auth.shared.oidcFailed"));
	}
}

// The OIDC providers the server advertises that have a brand to show. With
// none, the email form is the only method and shows straight away; otherwise it
// is one choice in the picker. `?method=email` opens it directly.
const { oidcProviders, isPending: methodsPending } = useAuthCapabilities();
const providers = computed(() =>
	oidcProviders.value.filter((provider) => OIDC_BRANDS[provider]),
);
const emailChosen = ref(useRoute().query.method === "email");
// Nothing shows until the methods are first known, so a provider arriving late
// can't swap the form out from under someone typing. With none to offer (or
// when they couldn't be read) the email form is the way in, and it stays once
// shown, even if a retry later finds providers.
watchEffect(() => {
	if (!methodsPending.value && providers.value.length === 0)
		emailChosen.value = true;
});
const showPicker = computed(() => !emailChosen.value && !methodsPending.value);

const usernameInput = ref<InstanceType<typeof Input>>();
async function chooseEmail(): Promise<void> {
	emailChosen.value = true;
	await nextTick();
	(usernameInput.value?.$el as HTMLInputElement | undefined)?.focus();
}
</script>

<template>
  <div>
    <AuthHeading :title="t('auth.signup.heading')" />

    <AuthMethodPicker
      v-if="showPicker"
      :providers="providers"
      :pending="oidcPending"
      @provider="handleOidcSignIn"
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
        <div class="relative">
          <Input
            id="password"
            v-model="password"
            name="password"
            data-testid="signup-password"
            :type="showPassword ? 'text' : 'password'"
            class="h-11 pr-10"
            required
            autocomplete="new-password"
          />
          <button
            type="button"
            :aria-label="
              showPassword ? t('common.hidePassword') : t('common.showPassword')
            "
            :aria-pressed="showPassword"
            class="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
            @click="showPassword = !showPassword"
          >
            <EyeOff v-if="showPassword" :size="16" />
            <Eye v-else :size="16" />
          </button>
        </div>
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
        to="/auth/login"
        class="font-medium text-foreground underline-offset-4 hover:underline"
      >
        {{ t("auth.shared.signIn") }}
      </NuxtLink>
    </p>
  </div>
</template>
