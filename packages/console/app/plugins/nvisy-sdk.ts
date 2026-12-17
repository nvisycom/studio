import type { ShallowRef } from "vue";
import { type NvisyOptions, Nvisy } from "@nvisy/sdk";
import { GATEWAY_STATUSES } from "#console/utils/errors";

declare module "#app" {
	interface NuxtApp {
		$nvisyClient: ShallowRef<Nvisy | null>;
	}
}

// The readable CSRF cookie the SPA echoes back on state-changing requests (the
// double-submit check). The HttpOnly session cookie authenticates; this proves
// the request came from our own page.
const CSRF_COOKIE_NAME = "nvisy.csrf";
const CSRF_HEADER_NAME = "x-csrf-token";
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function csrfToken(): string | null {
	if (!import.meta.client) return null;
	const match = document.cookie
		.split("; ")
		.find((c) => c.startsWith(`${CSRF_COOKIE_NAME}=`));
	return match
		? decodeURIComponent(match.slice(CSRF_COOKIE_NAME.length + 1))
		: null;
}

/**
 * Wrap a fetch so state-changing requests echo the CSRF token for the
 * double-submit check. The session cookie itself is sent by the SDK's own
 * `credentials: "include"` option; only the CSRF header is the app's job (the
 * SDK is transport-agnostic and doesn't know the cookie's name).
 *
 * openapi-fetch invokes this with a built `Request` as the first arg (not an
 * `init` object), so the method and headers are read from the `Request`, and a
 * new `Request` is derived to add the header. A plain `(url, init)` call (should
 * any caller use one) is handled too.
 */
function withCsrf(base: typeof globalThis.fetch): typeof globalThis.fetch {
	return (input, init) => {
		const isRequest = input instanceof Request;
		const method = (
			init?.method ?? (isRequest ? input.method : "GET")
		).toUpperCase();
		if (!UNSAFE_METHODS.has(method)) return base(input, init);

		const token = csrfToken();
		if (!token) return base(input, init);

		const headers = new Headers(
			init?.headers ?? (isRequest ? input.headers : undefined),
		);
		headers.set(CSRF_HEADER_NAME, token);
		// Re-issue the Request so the added header takes effect (a Request's
		// headers are otherwise fixed at construction).
		if (isRequest) return base(new Request(input, { headers }));
		return base(input, { ...init, headers });
	};
}

// A request the server doesn't answer rejects instead of hanging forever, so an
// unreachable or asleep server surfaces as an error rather than an endless
// spinner. The clock stops once the response's headers arrive: an event stream
// (a running detection, notifications) or a large download then takes as long
// as it needs. The timeout is merged with any signal the caller set (navigation
// aborts, dropped stale queries), so both still cancel.
const REQUEST_TIMEOUT_MS = 20_000;
function withTimeout(
	base: typeof globalThis.fetch,
	message: () => string,
): typeof globalThis.fetch {
	return async (input, init) => {
		const timeout = new AbortController();
		const timer = setTimeout(
			() => timeout.abort(new DOMException(message(), "TimeoutError")),
			REQUEST_TIMEOUT_MS,
		);
		const isRequest = input instanceof Request;
		const existing = init?.signal ?? (isRequest ? input.signal : undefined);
		const signal = existing
			? AbortSignal.any([existing, timeout.signal])
			: timeout.signal;
		try {
			return isRequest
				? await base(new Request(input, { ...init, signal }))
				: await base(input, { ...init, signal });
		} finally {
			clearTimeout(timer);
		}
	};
}

/**
 * Give "the server isn't there" one message, whichever way it shows up: the
 * fetch rejecting because nothing answered, or a gateway in front of the API
 * (the dev proxy, a load balancer) answering 502/503/504 for it, with its own
 * body rather than the API's JSON. A cancelled or timed-out request (its signal
 * aborted) keeps its own error. Queries retry either case (see
 * `colada.options`), since the server may just be starting.
 */
function withUnreachable(
	base: typeof globalThis.fetch,
	message: () => string,
): typeof globalThis.fetch {
	return async (input, init) => {
		let response: Response;
		try {
			response = await base(input, init);
		} catch (error) {
			const signal =
				init?.signal ?? (input instanceof Request ? input.signal : null);
			if (signal?.aborted) throw error;
			throw new Error(message(), { cause: error });
		}
		const fromGateway =
			GATEWAY_STATUSES.has(response.status) &&
			!response.headers.get("content-type")?.includes("json");
		if (!fromGateway) return response;
		return Response.json(
			{ name: "Unreachable", message: message() },
			{ status: response.status, statusText: response.statusText },
		);
	};
}

export default defineNuxtPlugin((nuxtApp) => {
	const config = useRuntimeConfig();
	const { isAuthenticated, clearAuth } = useAuth();
	// The base URL is user-overridable (desktop connects to a self-hosted
	// server); rebuild the client when it changes.
	const { baseUrl } = useApiBaseUrl();
	// A custom fetch (desktop injects Tauri's native fetch to bypass CORS); the
	// SDK falls back to the global fetch when this is undefined (web).
	const { apiFetch } = useApiFetch();
	// Desktop authenticates with a bearer token (external-browser sign-in) rather
	// than cookies; a desktop build sends `Authorization: Bearer` and skips the
	// cookie/CSRF machinery. `isDesktop` (not token presence) selects the transport
	// so a desktop build never sends cookies over the Tauri fetch, even mid-login.
	const { desktopToken, isDesktop } = useDesktopAuth();
	// Capture the router in plugin setup context; the response handler below
	// runs from a fetch callback where composables like useRoute aren't valid.
	const router = useRouter();

	// A sliding session can lapse (idle timeout, server-side revocation). A 401
	// (missing/invalid session) means it's gone: clear it and bounce to login so
	// a dead session never renders the app shell. NOT 403 — under cookie auth a
	// 403 is a permission denial or a CSRF-check failure, both of which leave the
	// session intact, so logging out on them would wrongly kick the user.
	function handleUnauthorized(status: number) {
		if (status !== 401) return;
		if (!isAuthenticated.value) return; // already signed out

		clearAuth();

		if (!router.currentRoute.value.path.startsWith("/auth/")) {
			router.push("/auth/login");
		}
	}

	// The auth transport: a desktop build authenticates with a bearer token over
	// the plain fetch; the web authenticates with the browser cookie session
	// (`session: true`, which sends `credentials: "include"`) over a fetch wrapped
	// to echo the CSRF header. Keyed on `isDesktop`, never on token presence, so a
	// desktop build never falls back to the cookie path. Two modes, never mixed.
	function authTransport(): NvisyOptions {
		// Every request gets the timeout, and one message for a server that
		// isn't there. The timeout wraps the outside so its abort reaches the
		// inner wrapper's signal.
		const fetch = withTimeout(
			withUnreachable(apiFetch.value ?? globalThis.fetch, () =>
				nuxtApp.$i18n.t("common.errors.unreachable"),
			),
			() => nuxtApp.$i18n.t("common.errors.timedOut"),
		);
		const base = {
			baseUrl: baseUrl.value,
			withLogging: config.public.nvisySdkLogging as boolean,
		};
		if (isDesktop.value) {
			return { ...base, apiToken: desktopToken.value ?? "", fetch };
		}
		return { ...base, session: true, fetch: withCsrf(fetch) };
	}

	function makeClient(): Nvisy {
		const client = new Nvisy(authTransport());
		// Intercept auth failures globally on every request.
		client.api.use({
			onResponse({ response }) {
				handleUnauthorized(response.status);
				return response;
			},
		});
		return client;
	}

	// shallowRef (not computed): building a client is a side effect, and the SDK
	// holds private class fields that a deep reactive proxy would break.
	const nvisyClient: ShallowRef<Nvisy | null> = shallowRef(null);
	// Switching servers invalidates the whole session: it was minted by the old
	// server and every cached query holds the old server's data. Clear auth +
	// cache so the app returns to a clean login against the new server. Track the
	// previous value so a fetch-only change still just rebuilds the client.
	let prevBaseUrl = baseUrl.value;
	watch(
		// `desktopToken` is a source too: a token that changes value (not just
		// null↔set) must rebuild the client, which `isAuthenticated` alone misses.
		[isAuthenticated, baseUrl, apiFetch, desktopToken],
		([authed, currentBaseUrl]) => {
			if (currentBaseUrl !== prevBaseUrl) {
				prevBaseUrl = currentBaseUrl;
				if (isAuthenticated.value) {
					// clearAuth() flips isAuthenticated, which re-triggers this watcher
					// to rebuild the client as null (signed out).
					clearAuth();
					return;
				}
			}
			// The client exists whenever there's a session; requests carry the
			// cookie. Off-session (logged out) there's nothing to talk to.
			nvisyClient.value = authed ? makeClient() : null;
		},
		{ immediate: true },
	);

	return {
		provide: {
			nvisyClient,
		},
	};
});
