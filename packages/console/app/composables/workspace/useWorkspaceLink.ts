/**
 * Build workspace-scoped links. Workspace feature routes live under
 * `/w/{slug}/...`; `wLink` prefixes an app-relative path with the active
 * workspace slug (or another workspace's, when given) so call sites write
 * `wLink("/documents")` rather than interpolating the slug themselves.
 *
 * Non-workspace routes (`/auth/*`, `/account/*`, `/join/*`) are not scoped and
 * should be passed to `NuxtLink`/`navigateTo` directly.
 */
export function useWorkspaceLink() {
	const { currentWorkspaceSlug } = useWorkspaces();

	function wLink(path = "/", slug = currentWorkspaceSlug.value): string {
		if (!slug) return "/";
		if (path === "/" || path === "") return `/w/${slug}`;
		return `/w/${slug}/${path.replace(/^\/+/, "")}`;
	}

	return { wLink };
}
