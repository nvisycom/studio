import type { InvitePreview } from "@nvisy/sdk/datatypes";

/**
 * An invite link's code: what it invites to (readable once signed in), and
 * accepting or declining it. Accepting refetches the workspace list so the
 * joined workspace is there to land in.
 */
export function useInviteCode(code: MaybeRefOrGetter<string>) {
	const { $nvisyClient } = useNuxtApp();
	const { isAuthenticated } = useAuth();
	const { refetch: refetchWorkspaces } = useWorkspaces();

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

	// One mutation for both replies, so its error is always the last reply's.
	const replyMutation = useMutation({
		mutation: (acceptInvite: boolean) =>
			requireClient().invites.replyToInviteCode(toValue(code), {
				acceptInvite,
			}),
		async onSuccess(_reply, acceptInvite) {
			if (acceptInvite) await refetchWorkspaces();
		},
	});
	const isReplying = (accept: boolean) =>
		computed(
			() =>
				replyMutation.isLoading.value &&
				replyMutation.variables.value === accept,
		);

	return {
		preview: previewQuery.data,
		isLoading: previewQuery.isLoading,
		error: previewQuery.error,
		acceptAsync: () => replyMutation.mutateAsync(true),
		isAccepting: isReplying(true),
		declineAsync: () => replyMutation.mutateAsync(false),
		isDeclining: isReplying(false),
		/** Why accepting or declining failed, the last time it did. */
		replyError: replyMutation.error,
	};
}
