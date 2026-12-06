/**
 * Guard an account page. They're all backed by the signed-in account, so on
 * desktop with no session (local-first, no account) their entry points are
 * hidden; a direct visit goes back to the app. Inert on the web, which always
 * has a session here.
 */
export function useAccountPage(): void {
	const { isDesktop } = usePlatform();
	const { isAuthenticated } = useAuth();
	watchEffect(() => {
		if (isDesktop.value && !isAuthenticated.value) navigateTo("/");
	});
}
