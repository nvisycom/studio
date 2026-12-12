/**
 * The web console's origin: where a link someone else opens has to point (a
 * certificate's verification page, an invite, the desktop sign-in page). The
 * server's advertised console comes first. Without one, a self-hosted server
 * (an API override) is taken to serve the console beside its API; otherwise
 * it's the configured hosted web app, else this page's own origin (the web app
 * itself). Never the desktop app's `tauri://` origin, which no one can open.
 * Only the server's answer says which of these applies.
 */
export function useConsoleOrigin() {
	const { override } = useApiBaseUrl();
	const { consoleUrl, isPending, settled } = useAuthCapabilities();
	const webAppUrl = useRuntimeConfig().public.webAppUrl as string;

	function pick(): string {
		return (
			originOf(consoleUrl.value) ??
			originOf(override.value) ??
			originOf(webAppUrl) ??
			window.location.origin
		);
	}

	return {
		/** The origin, or `null` until the server has answered. */
		origin: computed(() => (isPending.value ? null : pick())),
		/** The origin, once the server selected when it returns has answered. A
		 * server picked during the wait is waited for in turn, so a fallback is
		 * never returned for a server that just hasn't answered yet. */
		resolve: async (): Promise<string> => {
			do await settled();
			while (isPending.value);
			return pick();
		},
	};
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
