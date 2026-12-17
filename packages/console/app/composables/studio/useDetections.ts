import type {
	Artifacts,
	PartEntity,
	ReportSummary,
	WorkspaceDetectionSummary,
	WorkspaceDetectionsQuery,
} from "@nvisy/sdk/datatypes";
import type { MaybeRefOrGetter } from "vue";

/** Detections list filter: the API's query (status, document, policy). */
export type DetectionsFilter = WorkspaceDetectionsQuery;

/**
 * The active workspace's detections, narrowed by a reactive `filter` (status,
 * document, policy), and a detection's report download. A `null` filter fetches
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
	 * Download a detection's full report as JSON or CSV, saved under `fileName`.
	 * A backend that renders no CSV hands back JSON, saved with a `.json`
	 * extension instead.
	 */
	async function downloadReport(
		detectionId: string,
		format: "json" | "csv",
		fileName: string,
	): Promise<void> {
		if (!provider.value) throw new Error("No detection backend available");
		const blob = await provider.value.downloadReport(detectionId, format);
		const name = blob.type.startsWith("application/json")
			? fileName.replace(/\.(zip|csv)$/, ".json")
			: fileName;
		await saveBlob(blob, name);
	}

	return {
		detections: detectionsQuery.data,
		isLoading: detectionsQuery.isLoading,
		error: detectionsQuery.error,
		refresh: detectionsQuery.refresh,
		downloadReport,
	};
}

/** The cache key of a detection's report, which a fresh run seeds. */
export function detectionReportKey(
	workspaceId: string | null,
	detectionId: string | null,
) {
	return workspaceKey("detection-report", workspaceId, detectionId);
}

/**
 * A detection's entities (what it found, without trails), from whichever
 * backend ran it. A stored report never changes, so it is fetched once per
 * detection and kept. `null` fetches nothing.
 */
export function useDetectionReport(
	detectionId: MaybeRefOrGetter<string | null>,
) {
	const { currentWorkspaceId, enabled } = useWorkspaceContext();
	const { provider } = useDetectionProvider();

	const query = useQuery<ReportSummary>({
		key: () =>
			detectionReportKey(currentWorkspaceId.value, toValue(detectionId)),
		staleTime: Number.POSITIVE_INFINITY,
		enabled: () => enabled() && !!provider.value && !!toValue(detectionId),
		query: () => {
			const id = toValue(detectionId);
			if (!provider.value || !id) throw new Error("No detection selected");
			return provider.value.loadReport(id);
		},
	});

	return {
		report: computed(() => query.data.value ?? null),
		isLoading: query.isLoading,
		error: query.error,
	};
}

/**
 * One entity of a detection with its full trail, fetched when asked for and
 * kept like the report. `null` for either id fetches nothing.
 */
export function useDetectionEntity(
	detectionId: MaybeRefOrGetter<string | null>,
	entityId: MaybeRefOrGetter<string | null>,
) {
	const { currentWorkspaceId, enabled } = useWorkspaceContext();
	const { provider } = useDetectionProvider();

	const query = useQuery<PartEntity>({
		key: () =>
			workspaceKey(
				"detection-entity",
				currentWorkspaceId.value,
				toValue(detectionId),
				toValue(entityId),
			),
		staleTime: Number.POSITIVE_INFINITY,
		enabled: () =>
			enabled() &&
			!!provider.value &&
			!!toValue(detectionId) &&
			!!toValue(entityId),
		query: () => {
			const detection = toValue(detectionId);
			const entity = toValue(entityId);
			if (!provider.value || !detection || !entity)
				throw new Error("No entity selected");
			return provider.value.loadEntity(detection, entity);
		},
	});

	return {
		entity: computed(() => query.data.value ?? null),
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
