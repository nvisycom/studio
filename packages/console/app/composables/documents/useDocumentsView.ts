import type {
	CountWorkspaceDocumentStages,
	DocumentStage,
	FormatToken,
} from "@nvisy/sdk/datatypes";
import { GROUP_STAGES } from "./useDocumentGroup";
import { ALL_STAGES } from "./useDocumentStageCounts";
import { refDebounced } from "@vueuse/core";

/**
 * Shared view state for the Documents page: search, filters and the tab, plus
 * the derived documents query. Held at module scope so the page
 * body and the header controls (rendered separately, in the app header) read
 * and write the same state — the way the studio shares its open-files store.
 *
 * Data fetching, selection, and dialogs stay in the page; this owns only what
 * both the header and the body need.
 */

const searchQuery = ref("");
const selectedFormats = ref<FormatToken[]>([]);

/** The Documents page's tabs: every original, or one group's. */
export type DocumentsTab = "all" | "review" | "redact" | "redacted";
/** The stages each tab lists, as its group does; `all` lists every stage. */
const DOCUMENTS_TAB_STAGES: Record<DocumentsTab, DocumentStage[] | null> = {
	all: null,
	review: GROUP_STAGES.review,
	redact: GROUP_STAGES.redact,
	redacted: GROUP_STAGES.done,
};
/** The stages a tab lists, every one for `all`. */
export function tabStages(tab: DocumentsTab): DocumentStage[] {
	return DOCUMENTS_TAB_STAGES[tab] ?? ALL_STAGES;
}

/** The tabs, in order. */
export const DOCUMENTS_TABS = Object.keys(
	DOCUMENTS_TAB_STAGES,
) as DocumentsTab[];
const tab = ref<DocumentsTab>("all");
// Shared upload trigger: the header button flips this; the page binds the
// upload dialog's open state to it.
const uploadOpen = ref(false);
// Shared import trigger: the header button flips this; the page binds the
// import-from-connection dialog's open state to it.
const importOpen = ref(false);
// Whether an import was started from elsewhere (the integrations page navigates
// to Documents afterwards). The Documents page reads it on mount to poll for the
// incoming documents, then clears it.
const importStarted = ref(false);

// Format tokens offered in the filter, in display order.
const FORMAT_TOKENS: FormatToken[] = [
	"csv",
	"docx",
	"htm",
	"html",
	"jpeg",
	"jpg",
	"json",
	"log",
	"pdf",
	"png",
	"pptx",
	"tif",
	"tiff",
	"txt",
	"wav",
	"xlsx",
	"xml",
];

export function useDocumentsView() {
	const { t } = useI18n();

	// Server-side filtering: fold search + filters into the list query. Search
	// waits for a pause in typing, so each keystroke isn't a round of requests.
	const search = refDebounced(
		computed(() => searchQuery.value.trim()),
		250,
	);
	// The filters without the tab's stages: what the stage counts are under.
	const filterQuery = computed<CountWorkspaceDocumentStages>(() => ({
		...(search.value && { search: search.value }),
		...(selectedFormats.value.length && { formats: selectedFormats.value }),
	}));
	// The stages the tab narrows the list to, or `null` for every one.
	const tabStageFilter = computed(() => DOCUMENTS_TAB_STAGES[tab.value]);

	const formatOptions = FORMAT_TOKENS.map((value) => ({ value, label: value }));

	const hasFilters = computed(
		() =>
			searchQuery.value.trim().length > 0 || selectedFormats.value.length > 0,
	);

	function clearFilters() {
		searchQuery.value = "";
		selectedFormats.value = [];
	}

	function openUpload() {
		uploadOpen.value = true;
	}

	function openImport() {
		importOpen.value = true;
	}

	// Mark that an import just started, for a Documents page mounting after a navigation
	// from elsewhere (the integrations connection row) to pick up.
	function markImportStarted() {
		importStarted.value = true;
	}

	// Consume the pending-import marker (returns whether one was set, and clears
	// it), so the Documents page polls exactly once after the navigation.
	function takeImportStarted(): boolean {
		const started = importStarted.value;
		importStarted.value = false;
		return started;
	}

	return {
		searchQuery,
		selectedFormats,
		tab,
		uploadOpen,
		importOpen,
		tabStageFilter,
		filterQuery,
		formatOptions,
		hasFilters,
		clearFilters,
		openUpload,
		openImport,
		markImportStarted,
		takeImportStarted,
	};
}
