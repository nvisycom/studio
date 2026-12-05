/**
 * The web console's origin: where a link someone else opens has to point (a
 * certificate's verification page, an invite). A self-hosted server serves the
 * console beside its API, so with a server override it's that server's origin;
 * otherwise the configured hosted web app, else this page's own origin (the web
 * app itself). Never the desktop app's `tauri://` origin, which no one can open.
 */
export function useConsoleOrigin() {
	const { override } = useApiBaseUrl();
	const webAppUrl = useRuntimeConfig().public.webAppUrl as string;

	return computed(() => {
		if (override.value) {
			try {
				return new URL(override.value).origin;
			} catch {
				// An unparseable override falls through to the configured console.
			}
		}
		return (webAppUrl || window.location.origin).replace(/\/+$/, "");
	});
}
