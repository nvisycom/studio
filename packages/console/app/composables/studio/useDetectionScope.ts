import type { WorkspaceDetectionSummary } from "@nvisy/sdk/datatypes";
import type { InjectionKey, Ref } from "vue";

/**
 * The labels a detection's policies scope, or null until they're known (or
 * with no detection). A reviewer's added finding is redacted only under a
 * label one of them scopes, so these are the labels an addition can take.
 */
export function useDetectionScope(
	detection: () => WorkspaceDetectionSummary | null,
): Ref<readonly string[] | null> {
	const ids = computed(
		() =>
			detection()
				?.policies.map((policy) => policy.id)
				.sort() ?? [],
	);
	const query = repositoryQuery(
		"policies",
		({ repository, workspaceId }) =>
			Promise.all(
				ids.value.map((id) => repository.policies.getPolicy(workspaceId, id)),
			),
		{
			extraKey: () => ["scope", ...ids.value],
			enabled: () => ids.value.length > 0,
		},
	);
	return computed(() => {
		const policies = query.data.value;
		if (!policies) return null;
		return [
			...new Set(
				policies.flatMap((policy) =>
					(policy.definition.scopes ?? []).flatMap((scope) => scope.labels),
				),
			),
		];
	});
}

// The labels the shown detection lets a reviewer's addition take.
const ADD_LABELS: InjectionKey<Ref<readonly string[] | null>> =
	Symbol("studio.addLabels");

/** Hand the previews the labels an addition can take (see `useDetectionScope`). */
export function provideAddLabels(labels: Ref<readonly string[] | null>) {
	provide(ADD_LABELS, labels);
}

/** The labels an addition can take, or null for any (none provided). */
export function useAddLabels(): Ref<readonly string[] | null> {
	return inject(ADD_LABELS, ref(null));
}
