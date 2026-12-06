<script setup lang="ts">
import { Button } from "#console/components/ui/button";
import { Input } from "#console/components/ui/input";
import { Label } from "#console/components/ui/label";
import { Checkbox } from "#console/components/ui/checkbox";
import { toast } from "vue-sonner";
import { PasswordInput } from "#console/components/shared";
import AuthHeading from "@/components/auth/AuthHeading.vue";
import AuthMethodPicker from "@/components/auth/AuthMethodPicker.vue";

const { t } = useI18n();

useHead({ title: () => t("auth.login.title") });

definePageMeta({
	layout: "auth",
});

const route = useRoute();
const { loginAsync, isLoggingIn, loginError, syncSession, isAuthenticated } =
	useAuth();

// Desktop external-browser sign-in: when the desktop app opened this page in the
// system browser, it passed a `redirect_uri` deep link. After login we mint a
// native-app token and hand it back on that link instead of entering the app
// here. On the plain web there's no `redirect_uri` and this is inert.
const { tryDesktopHandoff } = useDesktopSignInReturn();

// Form state. The identifier accepts an email OR a username (the SDK's Login
// takes a single `identifier`), so it isn't constrained to email input.
const identifier = ref("");
const password = ref("");
const rememberMe = ref(false);

async function handleLogin(): Promise<void> {
	try {
		await loginAsync({
			identifier: identifier.value,
			password: password.value,
			rememberMe: rememberMe.value,
		});
	} catch {
		// A failed login is surfaced via the mutation's error state.
		return;
	}
	// Desktop flow: hand the token back to the app and stop here (owns its own
	// error toast). Otherwise return the user to where they were headed.
	if (await tryDesktopHandoff()) return;
	navigateTo(destination.value ?? "/");
}

const identifierInput = ref<InstanceType<typeof Input>>();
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
	(identifierInput.value?.$el as HTMLInputElement | undefined)?.focus(),
);

// OIDC return: the server redirected back with `?signin=success|error` after
// setting (or failing to set) the session cookies. On success, adopt the
// session and continue to the intended destination; on error, surface it.
onMounted(async () => {
	// Desktop sign-in with an existing web session: the user is already
	// authenticated (the auth middleware let this page render because of the
	// `redirect_uri`), so there's nothing to log in — mint and hand off the token
	// straight away instead of making them re-enter credentials.
	if (isAuthenticated.value && (await tryDesktopHandoff())) return;

	const signin = route.query.signin;
	if (!signin) return;
	if (signin === "success") {
		syncSession();
		// Desktop flow hands the token back on the deep link carried through the
		// round-trip; otherwise land in the app here.
		if (await tryDesktopHandoff()) return;
		navigateTo(destination.value ?? "/");
	} else {
		toast.error(t("auth.shared.oidcFailed"));
		// Drop only `signin` so a reload doesn't re-toast — keep `redirect` and the
		// desktop `redirect_uri` so a retry still carries the callback.
		const { signin: _drop, ...rest } = route.query;
		navigateTo({ query: rest }, { replace: true });
	}
});
</script>

<template>
  <div>
    <AuthHeading :title="t('auth.login.heading')" />

    <AuthMethodPicker
      v-if="showPicker"
      :providers="providers"
      :pending="oidcPending"
      @provider="signInWith"
      @email="chooseEmail"
    />

    <form v-else-if="emailChosen" class="space-y-4" @submit.prevent="handleLogin">
      <div class="space-y-2">
        <Label for="identifier">{{ t("auth.login.identifier") }}</Label>
        <Input
          id="identifier"
          ref="identifierInput"
          v-model="identifier"
          name="identifier"
          type="text"
          class="h-11"
          required
          autocapitalize="none"
          autocomplete="username"
        />
      </div>

      <div class="space-y-2">
        <Label for="password">{{ t("auth.shared.password") }}</Label>
        <PasswordInput
          id="password"
          v-model="password"
          name="password"
          input-class="h-11"
          required
          autocomplete="current-password"
        />
      </div>

      <div class="flex items-center gap-2">
        <Checkbox id="remember" v-model="rememberMe" />
        <Label
          for="remember"
          class="cursor-pointer text-sm font-normal text-muted-foreground"
        >
          {{ t("auth.login.rememberMe") }}
        </Label>
      </div>

      <p v-if="loginError" role="alert" class="text-sm text-destructive">
        {{ loginError.message || t("auth.login.genericError") }}
      </p>

      <Button type="submit" class="h-11 w-full" :disabled="isLoggingIn">
        {{ isLoggingIn ? t("auth.login.submitting") : t("auth.login.submit") }}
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
      {{ t("auth.login.noAccount") }}
      <NuxtLink
        :to="{ path: '/auth/signup', query: flowQuery }"
        class="font-medium text-foreground underline-offset-4 hover:underline"
      >
        {{ t("auth.shared.signUp") }}
      </NuxtLink>
    </p>
  </div>
</template>
