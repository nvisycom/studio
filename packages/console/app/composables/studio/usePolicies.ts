import type {
	CreateWorkspacePolicy,
	UpdateWorkspacePolicy,
} from "@nvisy/sdk/datatypes";
import type { MaybeRefOrGetter } from "vue";

/** The query key of one policy, for its editor. */
function policyKey(workspaceId: string | null, id: string) {
	return workspaceKey("policies", workspaceId, "one", id);
}

function useCreatePolicyMutation() {
	return repositoryMutation(
		({ repository, workspaceId }, policy: CreateWorkspacePolicy) =>
			repository.policies.createPolicy(workspaceId, policy),
		{ invalidates: "policies" },
	);
}

/** Creating a policy, for a page that has none open (the template gallery). */
export function useCreatePolicy() {
	const mutation = useCreatePolicyMutation();
	return {
		createPolicyAsync: mutation.mutateAsync,
		isCreating: mutation.isLoading,
	};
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
 * that create or change one. Doesn't load the list. A null id (a new policy)
 * fetches nothing.
 */
export function usePolicy(policyId: MaybeRefOrGetter<string | null>) {
	const id = computed(() => toValue(policyId));
	const query = repositoryQuery(
		"policies",
		({ repository, workspaceId }) =>
			repository.policies.getPolicy(workspaceId, id.value as string),
		{
			extraKey: () => ["one", id.value],
			enabled: () => !!id.value,
		},
	);
	const createPolicyMutation = useCreatePolicyMutation();
	const updatePolicyMutation = useUpdatePolicyMutation();
	return {
		policy: query.data,
		isPending: query.isPending,
		error: query.error,
		refresh: query.refresh,
		createPolicyAsync: createPolicyMutation.mutateAsync,
		isCreating: createPolicyMutation.isLoading,
		updatePolicyAsync: updatePolicyMutation.mutateAsync,
		isUpdating: updatePolicyMutation.isLoading,
	};
}

/**
 * The workspace's policies, every page of them, and the actions the list
 * offers: deleting and promoting.
 */
export function usePolicies() {
	const { requireRepository } = useWorkspaceContext();

	// The list is paginated (local or server); `fetchAllPages` follows the
	// cursor to the end.
	const policiesQuery = repositoryQuery(
		"policies",
		({ repository, workspaceId }) =>
			fetchAllPages((after) =>
				repository.policies.listPolicies(workspaceId, { after }),
			),
	);

	// A delete drops the row at once.
	const optimistic = useOptimisticList(policiesQuery.data, (p) => p.id);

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
		deletePolicyAsync: deletePolicyMutation.mutateAsync,
		isDeleting: deletePolicyMutation.isLoading,
		promotePolicyAsync: promotePolicyMutation.mutateAsync,
		isPromoting: promotePolicyMutation.isLoading,
	};
}
