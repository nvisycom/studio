import type { InvitePreview } from "@nvisy/sdk/datatypes";

/**
 * An invite link's code: what it invites to (readable once signed in), and
 * accepting or declining it. Accepting refreshes the workspace list so the
 * joined workspace is there to land in.
 */
export function useInviteCode(code: MaybeRefOrGetter<string>) {
	const { $nvisyClient } = useNuxtApp();
	const { isAuthenticated } = useAuth();
	const { refresh: refreshWorkspaces } = useWorkspaces();

	function requireClient() {
		const client = $nvisyClient.value;
		if (!client) throw new Error("Not authenticated");
		return client;
	}

	const previewQuery = useQuery({
		key: () => ["invite-preview", toValue(code)],
		query: (): Promise<InvitePreview> =>
			requireClient().invites.previewInvite(toValue(code)),
		enabled: () => !!toValue(code) && isAuthenticated.value,
	});

	const acceptMutation = useMutation({
		mutation: () =>
			requireClient().invites.replyToInviteCode(toValue(code), {
				acceptInvite: true,
			}),
		onSuccess: () => refreshWorkspaces(),
	});
	const declineMutation = useMutation({
		mutation: () =>
			requireClient().invites.replyToInviteCode(toValue(code), {
				acceptInvite: false,
			}),
	});

	return {
		preview: previewQuery.data,
		isLoading: previewQuery.isLoading,
		error: previewQuery.error,
		acceptAsync: acceptMutation.mutateAsync,
		isAccepting: acceptMutation.isLoading,
		declineAsync: declineMutation.mutateAsync,
		isDeclining: declineMutation.isLoading,
		/** Why accepting or declining failed, the last time it did. */
		replyError: computed(
			() => acceptMutation.error.value ?? declineMutation.error.value,
		),
	};
}
