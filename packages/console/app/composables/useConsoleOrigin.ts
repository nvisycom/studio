/**
 * The web console's origin: where a link someone else opens has to point (a
 * certificate's verification page, an invite, the desktop sign-in page). The
 * server's advertised console comes first. Without one, a self-hosted server
 * (an API override) is taken to serve the console beside its API; otherwise
 * it's the configured hosted web app, else this page's own origin (the web app
 * itself). Never the desktop app's `tauri://` origin, which no one can open.
 */
export function useConsoleOrigin() {
	const { override } = useApiBaseUrl();
	const { consoleUrl } = useAuthCapabilities();
	const webAppUrl = useRuntimeConfig().public.webAppUrl as string;

	return computed(
		() =>
			originOf(consoleUrl.value) ??
			originOf(override.value) ??
			(webAppUrl || window.location.origin).replace(/\/+$/, ""),
	);
}

/** A URL's origin, or `null` when there's none or it doesn't parse. */
function originOf(url: string | null | undefined): string | null {
	if (!url) return null;
	try {
		return new URL(url).origin;
	} catch {
		return null;
	}
}
