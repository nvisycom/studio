import type {
	CountWorkspaceDocumentStages,
	DocumentStage,
	FormatToken,
	ListWorkspaceDocuments,
} from "@nvisy/sdk/datatypes";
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

/** The Documents page's tabs: every original, or those at a few stages. */
export type DocumentsTab = "all" | "review" | "redact" | "redacted";
/** The stages each tab lists; `all` lists every stage. */
const DOCUMENTS_TAB_STAGES: Record<DocumentsTab, DocumentStage[] | null> = {
	all: null,
	review: ["in_review"],
	redact: ["detected"],
	redacted: ["redacted", "approved"],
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
// When an import was started from elsewhere (the integrations page navigates to
// Files afterwards), the timestamp it started. The Files page reads it on mount
// to poll for the incoming documents, then clears it.
const importStartedAt = ref<number | null>(null);

/** Format tokens offered in the filter, in display order. */
export const FORMAT_TOKENS: FormatToken[] = [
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
	const documentsQuery = computed<ListWorkspaceDocuments>(() => {
		const stage = DOCUMENTS_TAB_STAGES[tab.value];
		return { ...filterQuery.value, ...(stage && { stage }) };
	});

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
		importStartedAt.value = Date.now();
	}

	// Consume the pending-import marker (returns whether one was set, and clears
	// it), so the Documents page polls exactly once after the navigation.
	function takeImportStarted(): boolean {
		const started = importStartedAt.value !== null;
		importStartedAt.value = null;
		return started;
	}

	return {
		searchQuery,
		selectedFormats,
		tab,
		uploadOpen,
		importOpen,
		documentsQuery,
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
