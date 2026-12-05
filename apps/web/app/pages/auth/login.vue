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

useHead({ title: () => t("auth.login.title") });

definePageMeta({
	layout: "auth",
});

const {
	loginAsync,
	isLoggingIn,
	loginError,
	startOidcSignIn,
	syncSession,
	isAuthenticated,
} = useAuth();

// Desktop external-browser sign-in: when the desktop app opened this page in the
// system browser, it passed a `redirect_uri` deep link. After login we mint a
// native-app token and hand it back on that link instead of entering the app
// here. On the plain web there's no `redirect_uri` and this is inert.
const { callbackFromRoute, tryDesktopHandoff } = useDesktopSignInReturn();

// Form state. The identifier accepts an email OR a username (the SDK's Login
// takes a single `identifier`), so it isn't constrained to email input.
const identifier = ref("");
const password = ref("");
const rememberMe = ref(false);
const showPassword = ref(false);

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
	navigateTo(safeRedirectPath(useRoute().query.redirect) ?? "/");
}

// Sign in with an OIDC provider: ask the server for the provider's authorize
// URL and hand the browser to it. The server's callback signs the user in
// (setting the session cookies) and redirects back here with `?signin=...`; the
// return handler below finishes the flow. We come back to this page (carrying
// the intended `redirect`) rather than straight to the destination, so the
// return handler runs before the app shell mounts. A full navigation.
const oidcPending = ref<IdentityProvider | null>(null);

async function handleOidcSignIn(provider: IdentityProvider): Promise<void> {
	oidcPending.value = provider;
	try {
		const returnUrl = new URL("/auth/login", window.location.origin);
		const dest = safeRedirectPath(useRoute().query.redirect);
		if (dest) returnUrl.searchParams.set("redirect", dest);
		// Carry the desktop deep link through the OIDC round-trip so the return
		// handler can mint and hand off the token after the provider signs us in.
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

const identifierInput = ref<InstanceType<typeof Input>>();
async function chooseEmail(): Promise<void> {
	emailChosen.value = true;
	await nextTick();
	(identifierInput.value?.$el as HTMLInputElement | undefined)?.focus();
}

// OIDC return: the server redirected back with `?signin=success|error` after
// setting (or failing to set) the session cookies. On success, adopt the
// session and continue to the intended destination; on error, surface it.
onMounted(async () => {
	const route = useRoute();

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
		navigateTo(safeRedirectPath(route.query.redirect) ?? "/");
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
      @provider="handleOidcSignIn"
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
        <div class="flex items-baseline justify-between">
          <Label for="password">{{ t("auth.shared.password") }}</Label>
          <NuxtLink
            to="/auth/forgot-password"
            class="text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            {{ t("auth.login.forgotPassword") }}
          </NuxtLink>
        </div>
        <div class="relative">
          <Input
            id="password"
            v-model="password"
            name="password"
            :type="showPassword ? 'text' : 'password'"
            class="h-11 pr-10"
            required
            autocomplete="current-password"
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
        to="/auth/signup"
        class="font-medium text-foreground underline-offset-4 hover:underline"
      >
        {{ t("auth.shared.signUp") }}
      </NuxtLink>
    </p>
  </div>
</template>
