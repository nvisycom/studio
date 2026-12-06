import type { IdentityProvider } from "@nvisy/sdk/datatypes";
import { toast } from "vue-sonner";
import { OIDC_BRANDS } from "~/utils/oidcBrands";

/**
 * The ways in that the login and sign-up pages offer, and where the flow goes
 * next. The providers are the OIDC ones the server advertises that have a brand
 * to show. With none, the email form is the only method and shows straight
 * away; otherwise it is one choice in the picker, and `?method=email` opens it
 * directly.
 *
 * The flow (the destination it was headed to, and the desktop app's deep link)
 * rides along on every hop: to the other auth page, and through the OIDC
 * round-trip back to the login page, which owns the `?signin=` return handler.
 */
export function useAuthMethods(focusEmail: () => void) {
	const { t } = useI18n();
	const route = useRoute();
	const { startOidcSignIn } = useAuth();
	const { callbackFromRoute } = useDesktopSignInReturn();
	const { oidcProviders, isPending: methodsPending } = useAuthCapabilities();

	const providers = computed(() =>
		oidcProviders.value.filter((provider) => OIDC_BRANDS[provider]),
	);
	const emailChosen = ref(route.query.method === "email");
	// Nothing shows until the methods are first known, so a provider arriving
	// late can't swap the form out from under someone typing. With none to offer
	// (or when they couldn't be read) the email form is the way in, and it stays
	// once shown, even if a retry later finds providers.
	watchEffect(() => {
		if (!methodsPending.value && providers.value.length === 0)
			emailChosen.value = true;
	});
	const showPicker = computed(
		() => !emailChosen.value && !methodsPending.value,
	);

	async function chooseEmail(): Promise<void> {
		emailChosen.value = true;
		await nextTick();
		focusEmail();
	}

	/** Where to land once signed in, when the flow was headed somewhere. */
	const destination = computed(() => safeRedirectPath(route.query.redirect));
	/** The query that carries the flow to another auth page. */
	const flowQuery = computed(() => {
		const query: Record<string, string> = {};
		if (destination.value) query.redirect = destination.value;
		const callback = callbackFromRoute();
		if (callback) query.redirect_uri = callback;
		return query;
	});

	const oidcPending = ref<IdentityProvider | null>(null);
	async function signInWith(provider: IdentityProvider): Promise<void> {
		oidcPending.value = provider;
		try {
			const returnUrl = new URL("/auth/login", window.location.origin);
			for (const [key, value] of Object.entries(flowQuery.value))
				returnUrl.searchParams.set(key, value);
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

	return {
		providers,
		emailChosen,
		showPicker,
		chooseEmail,
		destination,
		flowQuery,
		oidcPending,
		signInWith,
	};
}
