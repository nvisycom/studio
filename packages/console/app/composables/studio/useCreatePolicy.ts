// "New policy", from anywhere (the command palette, the overview setup step,
// the policies page): the editor is a page, so this goes there.
export function useCreatePolicy() {
	const { wLink } = useWorkspaceLink();
	function open() {
		return navigateTo(wLink("/policies/new"));
	}
	return { open };
}
