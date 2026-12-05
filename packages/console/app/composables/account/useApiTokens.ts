import type {
	AccountApiToken,
	AccountApiTokenWithJwt,
	CreateAccountApiToken,
	UpdateAccountApiToken,
} from "@nvisy/sdk/datatypes";

/**
 * Composable for API token operations
 */
export function useApiTokens() {
	const { $nvisyClient } = useNuxtApp();
	const { isAuthenticated } = useAuth();

	const tokensQuery = useQuery({
		key: ["apiTokens"],
		query: () => {
			const client = $nvisyClient.value;
			if (!client) throw new Error("Not authenticated");
			return fetchAllPages((after) =>
				client.apiTokens.listApiTokens({ after }),
			);
		},
		enabled: () => isAuthenticated.value,
	});

	// Tokens are keyed by id; a revoke drops the row immediately.
	const optimistic = useOptimisticList(tokensQuery.data, (tk) => tk.id);

	const createTokenMutation = useMutation({
		mutation: async (
			token: CreateAccountApiToken,
		): Promise<AccountApiTokenWithJwt> => {
			const client = $nvisyClient.value;
			if (!client) throw new Error("Not authenticated");
			return await client.apiTokens.createApiToken(token);
		},
		onSuccess() {
			tokensQuery.refresh();
		},
	});

	const updateTokenMutation = useMutation({
		mutation: async ({
			tokenId,
			updates,
		}: {
			tokenId: string;
			updates: UpdateAccountApiToken;
		}) => {
			const client = $nvisyClient.value;
			if (!client) throw new Error("Not authenticated");
			return await client.apiTokens.updateApiToken(tokenId, updates);
		},
		onSuccess() {
			tokensQuery.refresh();
		},
	});

	const revokeTokenMutation = useMutation({
		mutation: async (tokenId: string) => {
			const client = $nvisyClient.value;
			if (!client) throw new Error("Not authenticated");
			await client.apiTokens.revokeApiToken(tokenId);
		},
		onMutate: (tokenId) => optimistic.remove(tokenId),
		onError: (_error, tokenId) => optimistic.restore(tokenId),
		onSuccess() {
			tokensQuery.refresh();
		},
	});

	return {
		// Query state
		tokens: optimistic.items,
		isLoading: tokensQuery.isLoading,
		isPending: tokensQuery.isPending,
		error: tokensQuery.error,
		refresh: tokensQuery.refresh,

		// Create
		createToken: createTokenMutation.mutate,
		createTokenAsync: createTokenMutation.mutateAsync,
		isCreating: createTokenMutation.isLoading,
		createError: createTokenMutation.error,

		// Update
		updateToken: updateTokenMutation.mutate,
		updateTokenAsync: updateTokenMutation.mutateAsync,
		isUpdating: updateTokenMutation.isLoading,
		updateError: updateTokenMutation.error,

		// Revoke
		revokeToken: revokeTokenMutation.mutate,
		revokeTokenAsync: revokeTokenMutation.mutateAsync,
		isRevoking: revokeTokenMutation.isLoading,
		revokeError: revokeTokenMutation.error,
	};
}
