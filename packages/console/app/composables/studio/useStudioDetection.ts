import type {
	HiddenContentPolicy,
	WorkspaceDetection,
	WorkspaceDetectionSummary,
} from "@nvisy/sdk/datatypes";
import type { MaybeRefOrGetter } from "vue";
import type { StudioContent } from "#console/composables/studio/useStudioContent";
import type { DetectionSource } from "#console/providers/types";
import {
	sameHiddenPolicy,
	workspaceHiddenPolicy,
} from "#console/utils/hidden-content";

/** Lifecycle phase of the studio's detection. `complete` = analysis ready. */
export type StudioDetectionPhase =
	| "idle"
	| "restoring"
	| "running"
	| "complete"
	| "failed";

/**
 * Owns the studio's detection lifecycle for the active file: the detection
 * source (policies or labels), running a detection, restoring the file's most
 * recent detection, and the flattened entities the document + audit panel
 * render. This is the studio's long-running "job" — a detection can take seconds
 * to minutes — so it's the surface the desktop tray/notifications observe.
 *
 * Redaction (reviewer edits + applying them) is a separate concern; see
 * {@link useStudioRedaction}, which takes this composable's outputs as input.
 *
 * Call this once per studio page and share its result — the detection bar drives
 * the source controls while the audit panel and document overlay read the
 * entities, so both must observe the same state.
 */
export function useStudioDetection(
	fileId: MaybeRefOrGetter<string | null>,
	content: MaybeRefOrGetter<StudioContent | null>,
	fileName?: MaybeRefOrGetter<string | null>,
) {
	const { t } = useI18n();
	// Detection runs through the injected provider: the server flow, or the
	// on-device engine when offline. The provider owns run + restore; this
	// composable owns the source selection, phases, and restore orchestration.
	const { provider } = useDetectionProvider();
	// Native notifications for LOCAL events only. A server workspace already
	// notifies through the server's notification stream, so firing here too would
	// double up; a local, in-session run has no such stream, so the studio fires
	// the native one itself. No-op on web / server / when the event is disabled.
	const { notifications: native } = useNativeNotifications();
	const { currentWorkspace, currentWorkspaceIsLocal } = useWorkspaces();
	function notifyLocal(
		event: string,
		message: { title: string; body: string },
	) {
		if (currentWorkspaceIsLocal.value) native.value.emit?.(event, message);
	}

	/** The active detection backend, or throw the one canonical error. */
	function requireProvider() {
		const p = provider.value;
		if (!p) throw new Error("No detection backend available");
		return p;
	}

	// Configuring a NEW detection. One `source` drives it, chosen from two peers:
	// built-in `labels` (expanded into a policy by the server — the no-setup path)
	// or existing `policies`. An optional per-run scope (jurisdictions + languages)
	// applies to either. The matching picker state (labels / policyIds) feeds
	// whichever source is active. `labels` is the default as it needs no prior
	// setup, except in a local workspace, where only `policies` can run.
	const { policies } = usePolicies();
	const defaultSource = () =>
		currentWorkspaceIsLocal.value ? "policies" : "labels";
	const newSource = ref<"labels" | "policies">(defaultSource());
	// The workspace list (which tells us "local") may resolve after setup, so
	// re-apply the default once it does.
	watch(currentWorkspaceIsLocal, (local) => {
		if (local) newSource.value = "policies";
	});
	const newLabels = ref<string[]>([]);
	const newPolicyIds = ref<string[]>([]);
	const newCountries = ref<string[]>([]);
	const newLanguages = ref<string[]>([]);
	// What becomes of hidden content is the workspace's policy unless the
	// reviewer chooses otherwise for this run: their choice is kept only while
	// it differs from the workspace's.
	const workspaceHidden = computed(() =>
		workspaceHiddenPolicy(currentWorkspace.value?.settings),
	);
	const hiddenOverride = ref<HiddenContentPolicy | null>(null);
	const newHiddenContent = computed<HiddenContentPolicy>({
		get: () => hiddenOverride.value ?? workspaceHidden.value,
		set: (policy) => {
			hiddenOverride.value = sameHiddenPolicy(policy, workspaceHidden.value)
				? null
				: policy;
		},
	});
	/** Whether this run's hidden-content policy departs from the workspace's. */
	const hiddenContentChanged = computed(() => hiddenOverride.value != null);

	function resetNewDetection() {
		newSource.value = defaultSource();
		newLabels.value = [];
		newPolicyIds.value = [];
		newCountries.value = [];
		newLanguages.value = [];
		hiddenOverride.value = null;
	}

	// The optional per-run scope as the SDK `DocumentContext` shape, or undefined
	// when neither jurisdictions nor languages are set.
	const newScope = computed(() => {
		const countries = newCountries.value;
		const languages = newLanguages.value;
		if (!countries.length && !languages.length) return undefined;
		return {
			...(countries.length ? { countries: [...countries] } : {}),
			...(languages.length ? { languages: [...languages] } : {}),
		};
	});

	const phase = ref<StudioDetectionPhase>("idle");
	const detectionStatus = ref<WorkspaceDetection["status"] | null>(null);
	const errorMessage = ref("");

	// The detection whose report is shown — the target for redaction. Set when a
	// complete detection is shown (fresh or restored); cleared when there's none.
	const detectionId = ref<string | null>(null);
	// The active file's display name, so a redacted download gets a sensible name.
	const detectionFileName = ref<string | null>(null);

	// The shown detection's report, through the cached per-detection query: a
	// stored report never changes, so switching back to a detection (or
	// reopening its file) shows it without fetching again.
	const queryCache = useQueryCache();
	const { currentWorkspaceId } = useWorkspaceContext();
	const reportQuery = useDetectionReport(detectionId);
	const report = reportQuery.report;

	// Unified entity stream across modalities (text/tabular valued from the
	// document's content; image from the report's boxes), so the audit list,
	// count, and redaction work the same whether the file is a document or an
	// image.
	const { entities, contentEntities, categorizedGroups, count } =
		useStudioEntities(report, content);

	// The file's detections, newest-first — the list the reviewer picks from. On
	// file open it's fetched and the newest is auto-selected (its report shown),
	// so opening a file still lands on a result, with the rest a switch away. A
	// new run prepends its detection and selects it.
	const detections = ref<WorkspaceDetectionSummary[]>([]);
	/** The detection shown, from the file's list. */
	const shownDetection = computed(
		() => detections.value.find((d) => d.id === detectionId.value) ?? null,
	);
	const selectedDetectionId = ref<string | null>(null);
	// A load token so a slow list fetch or poll for a file or detection the user
	// has since switched away from can't overwrite newer state.
	let loadToken = 0;

	/** Settle a shown detection's phase from its report query: complete once the
	 *  report is in, failed once fetching it has failed. */
	function settleReport() {
		if (phase.value !== "restoring" || !detectionId.value) return;
		if (report.value) {
			detectionStatus.value = "complete";
			phase.value = "complete";
		} else if (reportQuery.error.value && !reportQuery.isLoading.value) {
			errorMessage.value = t("studio.audit.loadFailed");
			phase.value = "failed";
		}
	}
	watch([report, reportQuery.error, reportQuery.isLoading], settleReport);

	/** Show a complete detection's report (the `complete` path). */
	function showReport(id: string) {
		phase.value = "restoring";
		detectionStatus.value = null;
		errorMessage.value = "";
		detectionId.value = id;
		// A report already cached shows at once; otherwise the query fetches it
		// and the watch above settles the phase.
		if (report.value) settleReport();
	}

	/** Poll a still-pending selected detection until it settles, then show its
	 *  report (or its failure). Bounded by the load token so a file/selection
	 *  change cancels it. */
	async function pollPending(id: string, token: number, file: string | null) {
		while (token === loadToken && toValue(fileId) === file) {
			await new Promise((r) => setTimeout(r, 2500));
			if (token !== loadToken || toValue(fileId) !== file) return;
			let rows: WorkspaceDetectionSummary[];
			try {
				rows = await requireProvider().listForFile(file ?? "");
			} catch {
				continue; // transient; try again next tick
			}
			if (token !== loadToken || toValue(fileId) !== file) return;
			detections.value = rows;
			const row = rows.find((d) => d.id === id);
			if (!row) return; // gone
			detectionStatus.value = row.status;
			if (row.status === "complete") return showReport(id);
			if (row.status === "failed") {
				errorMessage.value = t("studio.audit.runFailed");
				phase.value = "failed";
				return;
			}
		}
	}

	/** Show a specific detection: load its report and make it the active one. A
	 *  completed detection's report is fetched; a pending one shows its status
	 *  and is polled until it settles; a failed one shows the failure. This is a
	 *  displayed selection, distinct from a run started via `run()`. */
	function loadDetection(id: string) {
		const file = toValue(fileId);
		const row = detections.value.find((d) => d.id === id);
		if (!row) return;
		const token = ++loadToken;
		selectedDetectionId.value = id;
		detectionFileName.value =
			row.inputDocumentName ?? toValue(fileName) ?? null;
		detectionStatus.value = row.status;
		if (row.status === "complete") {
			showReport(id);
		} else if (row.status === "failed") {
			detectionId.value = null;
			errorMessage.value = t("studio.audit.runFailed");
			phase.value = "failed";
		} else {
			// Pending: show the running state and poll until it settles.
			detectionId.value = null;
			errorMessage.value = "";
			phase.value = "running";
			void pollPending(id, token, file);
		}
	}

	// The detection source for the chosen kind, or null when nothing runnable is
	// selected yet (no labels / no policies). Scope and the hidden-content
	// choice ride along on either kind; a run that keeps the workspace's
	// hidden-content policy leaves it unsaid, so the workspace's applies.
	const activeSource = computed<DetectionSource | null>(() => {
		const scope = newScope.value;
		const hiddenContent = hiddenOverride.value;
		const extras = {
			...(scope && { scope }),
			...(hiddenContent && { hiddenContent }),
		};
		switch (newSource.value) {
			case "labels":
				return newLabels.value.length
					? { kind: "labels", labels: [...newLabels.value], ...extras }
					: null;
			case "policies":
				return newPolicyIds.value.length
					? { kind: "policy", policyIds: [...newPolicyIds.value], ...extras }
					: null;
		}
	});

	const canRun = computed(
		() =>
			!!toValue(fileId) &&
			!!activeSource.value &&
			phase.value !== "running" &&
			phase.value !== "restoring",
	);

	async function run() {
		const file = toValue(fileId);
		const source = activeSource.value;
		if (!file || !source) return;
		// Supersede any in-flight load, and capture the token so a detection that
		// finishes after the active file changed can't overwrite new state.
		const token = ++loadToken;
		phase.value = "running";
		detectionStatus.value = "pending";
		errorMessage.value = "";
		detectionId.value = null;
		detectionFileName.value = toValue(fileName) ?? null;
		try {
			const result = await requireProvider().produce(
				{
					fileId: file,
					name: toValue(fileName) ?? file,
					source,
				},
				(status) => {
					if (token === loadToken)
						detectionStatus.value = status as WorkspaceDetection["status"];
				},
			);
			if (token !== loadToken || toValue(fileId) !== file) return;
			// The run hands back its report, so seed the cache with it rather than
			// fetching it again.
			queryCache.setQueryData(
				detectionReportKey(currentWorkspaceId.value, result.detectionId),
				result.report,
			);
			selectedDetectionId.value = result.detectionId;
			showReport(result.detectionId);
			// Refresh the list so the new detection appears (and future switches see
			// it); best-effort — the run already shows its own result above.
			void requireProvider()
				.listForFile(file)
				.then((rows) => {
					if (toValue(fileId) === file) detections.value = rows;
				})
				.catch(() => {});

			// Fire a native "detection complete" notification (local events only;
			// the seam's pref check + device gate decide whether it actually shows).
			const name = toValue(fileName) ?? file;
			const count = result.report.parts.reduce(
				(total, part) => total + part.entities.length,
				0,
			);
			notifyLocal("detection.completed", {
				title: t("studio.notify.detectionComplete.title"),
				body: t("studio.notify.detectionComplete.body", count, {
					named: { count, name },
				}),
			});
		} catch (err) {
			if (token !== loadToken) return;
			phase.value = "failed";
			errorMessage.value = getErrorMessage(err, t("studio.audit.runFailed"));
			notifyLocal("detection.failed", {
				title: t("studio.notify.detectionFailed.title"),
				body: t("studio.notify.detectionFailed.body", {
					name: toValue(fileName) ?? file,
				}),
			});
		}
	}

	/** Clear all shown-detection state (no file, or a file with no detections). */
	function clearShown() {
		phase.value = "idle";
		detectionStatus.value = null;
		errorMessage.value = "";
		detectionId.value = null;
		detectionFileName.value = null;
		selectedDetectionId.value = null;
	}

	// On file open, fetch the file's detections and open the newest (its report),
	// leaving the rest as a list to switch to. The quick selection is reset so a
	// prior file's ad-hoc choice can't leak into this file's "New detection" form.
	watch(
		() => toValue(fileId),
		async (file) => {
			const token = ++loadToken;
			detections.value = [];
			resetNewDetection();
			if (!file) {
				clearShown();
				return;
			}
			phase.value = "restoring";
			detectionId.value = null;
			try {
				const rows = await requireProvider().listForFile(file);
				if (token !== loadToken || toValue(fileId) !== file) return;
				detections.value = rows;
				// Auto-open the newest COMPLETED detection (rows are newest-first), so
				// opening a file lands on a report, not a pending/failed row with no
				// report. Fall back to the newest of any status so the switcher still
				// reflects a selection; `loadDetection` shows its status in that case.
				const target = rows.find((d) => d.status === "complete") ?? rows[0];
				if (target) loadDetection(target.id);
				else clearShown();
			} catch {
				if (token === loadToken) clearShown();
			}
		},
		{ immediate: true },
	);

	return {
		policies,
		// New-detection config: one source + its picker state + optional scope.
		newSource,
		newLabels,
		newPolicyIds,
		newCountries,
		newLanguages,
		newHiddenContent,
		hiddenContentChanged,
		shownDetection,
		// The file's detections + which one is shown, and a switcher.
		detections,
		selectedDetectionId,
		loadDetection,
		phase,
		detectionStatus,
		report,
		detectionId,
		detectionFileName,
		errorMessage,
		entities,
		contentEntities,
		categorizedGroups,
		count,
		canRun,
		run,
	};
}
