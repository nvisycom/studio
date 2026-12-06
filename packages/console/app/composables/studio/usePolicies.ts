import type {
	CreateWorkspacePolicy,
	UpdateWorkspacePolicy,
} from "@nvisy/sdk/datatypes";
import type { MaybeRefOrGetter } from "vue";

// Writing a policy, shared by the list and the editor page.
function useCreatePolicyMutation() {
	return repositoryMutation(
		({ repository, workspaceId }, policy: CreateWorkspacePolicy) =>
			repository.policies.createPolicy(workspaceId, policy),
		{ invalidates: "policies" },
	);
}

/** The query key of one policy, for its editor. */
function policyKey(workspaceId: string | null, id: string) {
	return workspaceKey("policies", workspaceId, "one", id);
}

function useUpdatePolicyMutation() {
	const queryCache = useQueryCache();
	return repositoryMutation(
		async (
			{ repository, workspaceId },
			{
				policyId,
				updates,
			}: { policyId: string; updates: UpdateWorkspacePolicy },
		) => {
			const saved = await repository.policies.updatePolicy(
				workspaceId,
				policyId,
				updates,
			);
			// The saved policy, under the workspace it was saved in, so its editor
			// holds it whether or not the refetch that follows succeeds.
			queryCache.setQueryData(policyKey(workspaceId, saved.id), saved);
			return saved;
		},
		{ invalidates: "policies" },
	);
}

/**
 * One policy with its full definition, for its editor page, and the writes
 * that page makes. Doesn't load the list. A null id (a new policy) fetches
 * nothing.
 */
export function usePolicy(policyId: MaybeRefOrGetter<string | null>) {
	const { enabled, currentWorkspaceId } = useWorkspaceContext();
	const id = computed(() => toValue(policyId));
	const query = repositoryQuery(
		"policies",
		({ repository, workspaceId }) =>
			repository.policies.getPolicy(workspaceId, id.value as string),
		{
			key: () => policyKey(currentWorkspaceId.value, id.value ?? ""),
			enabled: () => enabled() && !!id.value,
		},
	);
	const createPolicyMutation = useCreatePolicyMutation();
	const updatePolicyMutation = useUpdatePolicyMutation();
	return {
		policy: query.data,
		isPending: query.isPending,
		error: query.error,
		createPolicyAsync: createPolicyMutation.mutateAsync,
		isCreating: createPolicyMutation.isLoading,
		updatePolicyAsync: updatePolicyMutation.mutateAsync,
		isUpdating: updatePolicyMutation.isLoading,
	};
}

/**
 * Composable for policy operations (workspace-scoped).
 */
export function usePolicies() {
	const { requireRepository } = useWorkspaceContext();

	// The policies page shows the whole list, so flatten every page. The
	// repository's `listPolicies` is paginated (local or server); `fetchAllPages`
	// follows the cursor until the list is exhausted.
	const policiesQuery = repositoryQuery(
		"policies",
		({ repository, workspaceId }) =>
			fetchAllPages((after) =>
				repository.policies.listPolicies(workspaceId, { after }),
			),
	);

	// Policies are keyed by slug; a delete drops the row immediately.
	const optimistic = useOptimisticList(policiesQuery.data, (p) => p.id);

	const createPolicyMutation = useCreatePolicyMutation();
	const updatePolicyMutation = useUpdatePolicyMutation();

	const deletePolicyMutation = repositoryMutation(
		({ repository, workspaceId }, policyId: string) =>
			repository.policies.deletePolicy(workspaceId, policyId),
		{
			invalidates: "policies",
			onMutate: (policyId) => optimistic.remove(policyId),
			onError: (_error, policyId) => optimistic.restore(policyId),
		},
	);

	// Promote a derived (ad-hoc) policy to an authored one: it becomes editable and
	// attachable to pipelines, keeping its id and definition, with a real name.
	const promotePolicyMutation = repositoryMutation(
		(
			{ repository, workspaceId },
			{ policyId, displayName }: { policyId: string; displayName: string },
		) =>
			repository.policies.promotePolicy(workspaceId, policyId, { displayName }),
		{ invalidates: "policies" },
	);

	return {
		policies: optimistic.items,
		isLoading: policiesQuery.isLoading,
		error: policiesQuery.error,
		refresh: policiesQuery.refresh,

		createPolicy: createPolicyMutation.mutate,
		createPolicyAsync: createPolicyMutation.mutateAsync,
		isCreating: createPolicyMutation.isLoading,
		createError: createPolicyMutation.error,

		updatePolicy: updatePolicyMutation.mutate,
		updatePolicyAsync: updatePolicyMutation.mutateAsync,
		isUpdating: updatePolicyMutation.isLoading,
		updateError: updatePolicyMutation.error,

		deletePolicy: deletePolicyMutation.mutate,
		deletePolicyAsync: deletePolicyMutation.mutateAsync,
		isDeleting: deletePolicyMutation.isLoading,
		deleteError: deletePolicyMutation.error,

		promotePolicy: promotePolicyMutation.mutate,
		promotePolicyAsync: promotePolicyMutation.mutateAsync,
		isPromoting: promotePolicyMutation.isLoading,
		promoteError: promotePolicyMutation.error,
	};
}
