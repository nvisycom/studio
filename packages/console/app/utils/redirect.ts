/**
 * Validate a post-login redirect target. Only a same-origin absolute path is
 * allowed — anything else (a protocol-relative `//host` or `/\host`, which
 * browsers read alike, an absolute URL, or a non-string) is rejected to avoid
 * an open-redirect. A tab or newline is refused anywhere: browsers drop them
 * when parsing a URL, so `/\t/host` reads as `//host`. Returns the safe path,
 * or `null` when there's nothing safe to redirect to.
 */
export function safeRedirectPath(target: unknown): string | null {
	if (typeof target !== "string" || /[\t\n\r]/.test(target)) return null;
	if (!target.startsWith("/") || /^\/[/\\]/.test(target)) return null;
	if (target === "/") return null; // the default landing — no need to preserve
	return target;
}
