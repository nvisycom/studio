import type {
	Artifacts,
	Audit,
	WorkspaceDetectionSummary,
	WorkspaceDetectionsQuery,
} from "@nvisy/sdk/datatypes";
import type { MaybeRefOrGetter } from "vue";

/** Detections list filter: the API's query (status, document, policy). */
export type DetectionsFilter = WorkspaceDetectionsQuery;

/**
 * The active workspace's detections, narrowed by a reactive `filter` (status,
 * document, policy), and a detection's audit download. A `null` filter fetches
 * nothing, for a caller still waiting on what to filter by.
 */
export function useDetections(
	filter?: MaybeRefOrGetter<DetectionsFilter | null>,
) {
	const { requireContext, enabled, currentWorkspaceId } = useWorkspaceContext();
	const { saveBlob } = useFileDownload();
	const { provider } = useDetectionProvider();

	const activeFilter = computed<DetectionsFilter | null>(() =>
		filter === undefined ? {} : toValue(filter),
	);

	// A provider that keeps its own history (the desktop's on-device runs) lists
	// it; otherwise the list is the server's.
	const localList = computed(() => provider.value?.list ?? null);

	// Not `workspaceQuery`: the local branch must run with no client, but
	// `workspaceQuery` resolves `requireContext()` (which throws offline) before
	// the body. So the client context is resolved only inside the server branch.
	const detectionsQuery = useQuery<WorkspaceDetectionSummary[]>({
		key: () =>
			workspaceKey(
				"detections",
				currentWorkspaceId.value,
				JSON.stringify(activeFilter.value),
			),
		enabled: () => enabled() && activeFilter.value !== null,
		query: async () => {
			const query = activeFilter.value ?? {};
			// Local history: list the on-device runs. Status filters don't apply
			// (every local run is a complete, user-triggered run), but the file
			// filter still narrows the list client-side.
			if (localList.value) {
				const { documentId } = query;
				let runs = await localList.value(currentWorkspaceId.value ?? "");
				if (documentId)
					runs = runs.filter((r) => r.inputDocumentId === documentId);
				return runs;
			}

			const { client, workspaceId } = requireContext();
			const result = await client.detections.listDetections(workspaceId, query);
			return result.items;
		},
	});

	/**
	 * Download a detection's audit as JSON or CSV, saved under `fileName`.
	 *
	 * A local run's audit is serialized here, as JSON only: the CSV export is a
	 * zip the server renders, so a local CSV request saves JSON under the same
	 * name with a `.json` extension.
	 */
	async function downloadAudit(
		detectionId: string,
		format: "json" | "csv",
		fileName: string,
	): Promise<void> {
		if (localList.value && provider.value) {
			const audit = await provider.value.loadAnalysis(detectionId);
			const json = JSON.stringify(audit, null, 2);
			const name = fileName.replace(/\.(zip|csv)$/, ".json");
			await saveBlob(new Blob([json], { type: "application/json" }), name);
			return;
		}
		const { client, workspaceId } = requireContext();
		const response = await client.detections.downloadAudit(
			workspaceId,
			detectionId,
			{ format },
		);
		await saveBlob(await response.blob(), fileName);
	}

	return {
		detections: detectionsQuery.data,
		isLoading: detectionsQuery.isLoading,
		error: detectionsQuery.error,
		refresh: detectionsQuery.refresh,
		downloadAudit,
	};
}

/**
 * A detection's analysis (its audit: the entities found and their provenance),
 * from whichever backend ran it. `null` fetches nothing.
 */
export function useDetectionAnalysis(
	detectionId: MaybeRefOrGetter<string | null>,
) {
	const { currentWorkspaceId, enabled } = useWorkspaceContext();
	const { provider } = useDetectionProvider();

	const query = useQuery<Audit>({
		key: () =>
			workspaceKey(
				"detection-analysis",
				currentWorkspaceId.value,
				toValue(detectionId),
			),
		enabled: () => enabled() && !!provider.value && !!toValue(detectionId),
		query: () => {
			const id = toValue(detectionId);
			if (!provider.value || !id) throw new Error("No detection selected");
			return provider.value.loadAnalysis(id);
		},
	});

	return {
		audit: computed(() => query.data.value ?? null),
		isLoading: query.isLoading,
		error: query.error,
	};
}

/**
 * A detection's enrichment intermediates: what its recognizers produced on the
 * way to entities (an image's OCR layout, an audio clip's transcript). `null`
 * while `detectionId` is null, and when the detection has none or its backend
 * keeps none.
 */
export function useDetectionIntermediates(
	detectionId: MaybeRefOrGetter<string | null>,
) {
	const { currentWorkspaceId, enabled } = useWorkspaceContext();
	const { provider } = useDetectionProvider();

	const query = useQuery<Artifacts | null>({
		key: () =>
			workspaceKey(
				"detection-intermediates",
				currentWorkspaceId.value,
				toValue(detectionId),
			),
		enabled: () => enabled() && !!provider.value && !!toValue(detectionId),
		query: async () => {
			const id = toValue(detectionId);
			if (!provider.value || !id) return null;
			return (await provider.value.loadIntermediates?.(id)) ?? null;
		},
	});

	return {
		intermediates: computed(() => query.data.value ?? null),
		isPending: query.isPending,
		error: query.error,
	};
}
