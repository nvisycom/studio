import type { Ref } from "vue";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import {
	type AddTextEntityInput,
	type AddedTextLocation,
	textPlacement,
} from "#console/composables/studio/useStudioRedaction";
import {
	type Settled,
	useSettledSelection,
} from "#console/composables/studio/useSettledSelection";
import { useAddLabels } from "#console/composables/studio/useDetectionScope";

/** One mark a selection adds: where it is, and what it says. */
export interface AddMark {
	location: AddedTextLocation;
	text: string;
}

// The catalog's generic "unresolved entity" label, the default for an add when
// it can take it, so a quick add doesn't force a label choice.
const DEFAULT_ADD_LABEL = "unresolved";

export interface AddEntityOptions<S extends object> {
	/** The element selections are read in. */
	container: Ref<HTMLElement | null>;
	/** A selection in the view's own terms, or null where it can't be placed. */
	resolve: (range: Range) => S | null;
	/**
	 * The marks a placed selection adds: usually one, one per page for a PDF
	 * selection across pages. Null (or a failure) when it can't be marked.
	 */
	marks: (
		selection: Settled<S>,
	) => AddMark[] | null | Promise<AddMark[] | null>;
	/** Whether adding is open (the detection is complete). */
	canAdd: () => boolean;
	/** Adds a confirmed mark. */
	add: (input: AddTextEntityInput) => void;
	/** Told when a selection couldn't be marked, with why when known. */
	unplaced?: (error?: unknown) => void;
}

/**
 * The add-a-finding flow every text preview shares. A settled selection
 * becomes pending marks, frozen (so the popover survives the browser selection
 * clearing when the reviewer picks a label) and highlighted in the "pending"
 * style, until the reviewer confirms them under a label or cancels. Before
 * adding is open, a selection only shows a hint and is left alone.
 */
export function useAddEntity<S extends object>(options: AddEntityOptions<S>) {
	const { resolveLabel } = useLabels();
	const addLabels = useAddLabels();

	/** The label an addition starts with: "unresolved" when the detection
	 *  scopes it (and the catalog has it), else the first it scopes. */
	function defaultLabel(): string {
		const allowed = addLabels.value;
		if (!allowed)
			return resolveLabel(DEFAULT_ADD_LABEL) ? DEFAULT_ADD_LABEL : "";
		return allowed.includes(DEFAULT_ADD_LABEL)
			? DEFAULT_ADD_LABEL
			: (allowed[0] ?? "");
	}
	const pending = shallowRef<{ marks: AddMark[]; rect: DOMRect } | null>(null);
	const label = ref("");
	const hintRect = ref<DOMRect | null>(null);
	const { selection, clear } = useSettledSelection(
		options.container,
		options.resolve,
	);

	watch(selection, async (settled) => {
		if (!settled) {
			hintRect.value = null;
			return;
		}
		if (!options.canAdd()) {
			hintRect.value = settled.rect;
			return;
		}
		hintRect.value = null;
		let marks: AddMark[] | null;
		try {
			marks = await options.marks(settled);
		} catch (error) {
			options.unplaced?.(error);
			return;
		}
		if (!marks?.length) {
			options.unplaced?.();
			return;
		}
		pending.value = { marks, rect: settled.rect };
		label.value = defaultLabel();
		// The pending highlight marks the selection now; drop the browser's.
		window.getSelection()?.removeAllRanges();
	});

	/** The pending marks as findings, in the "pending" style. */
	const pendingEntities = computed<TextEntityView[]>(
		() =>
			pending.value?.marks.map((mark, index) => ({
				id: `__pending__:${index}`,
				label: "",
				category: "pending",
				confidence: 1,
				// Marked on the preview, never listed or revealed.
				placement: "page" as const,
				reveal: "none" as const,
				...textPlacement(mark.location),
			})) ?? [],
	);

	function cancel() {
		pending.value = null;
		label.value = "";
		clear();
		window.getSelection()?.removeAllRanges();
	}

	function confirm() {
		const marks = pending.value?.marks;
		if (!marks || !label.value) return;
		for (const mark of marks)
			options.add({
				label: label.value,
				text: mark.text,
				location: mark.location,
			});
		cancel();
	}

	return { pending, label, hintRect, pendingEntities, cancel, confirm };
}
