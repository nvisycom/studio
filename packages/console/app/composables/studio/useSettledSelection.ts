import type { Ref } from "vue";
import { useEventListener } from "@vueuse/core";

/** A settled selection: what a view resolved it to, its text, and its rect. */
export type Settled<T> = T & {
	text: string;
	/** Viewport rect of the selection, for anchoring a popover. */
	rect: DOMRect;
};

/**
 * Track the user's text selection inside `container` and expose it, as
 * `resolve` places it in the view's own terms (char offsets, page boxes, a
 * cell), only once it's *settled*: the pointer or key released, never mid-drag,
 * since acting on a live selection (opening a popover) interrupts the drag.
 * Only selections wholly inside the container are reported, and only those
 * `resolve` can place; collapsing or clicking away clears it.
 */
export function useSettledSelection<T extends object>(
	container: Ref<HTMLElement | null>,
	resolve: (range: Range) => T | null,
) {
	const selection = ref<Settled<T> | null>(null) as Ref<Settled<T> | null>;

	function clear() {
		selection.value = null;
	}

	function read(): Settled<T> | null {
		const root = container.value;
		const sel = window.getSelection();
		if (!root || !sel || sel.isCollapsed || sel.rangeCount === 0) return null;
		const range = sel.getRangeAt(0);
		if (
			!root.contains(range.startContainer) ||
			!root.contains(range.endContainer)
		)
			return null;
		const placed = resolve(range);
		if (!placed) return null;
		return {
			...placed,
			text: sel.toString(),
			rect: range.getBoundingClientRect(),
		};
	}

	function settle() {
		selection.value = read();
	}
	useEventListener(document, "mouseup", settle);
	useEventListener(document, "keyup", settle);

	// Clear as soon as the selection collapses (a click elsewhere), so a stale
	// span doesn't linger after the user dismisses it.
	useEventListener(document, "selectionchange", () => {
		const sel = window.getSelection();
		if (!sel || sel.isCollapsed) clear();
	});

	return { selection, clear };
}

// A selection boundary (node + offset within it) as a char offset of the shown
// text, from the nearest ancestor carrying `data-start` (its run's char offset).
// Each run element holds a single text node, so the offset adds directly.
function charOffsetOf(node: Node, offsetInNode: number): number | null {
	const el =
		node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
	const run = el?.closest<HTMLElement>("[data-start]");
	if (!run?.dataset.start) return null;
	const base = Number(run.dataset.start);
	return Number.isFinite(base) ? base + offsetInNode : null;
}

/** A selection as char offsets of the shown text (runs tagged `data-start`). */
export function charOffsets(
	range: Range,
): { start: number; end: number } | null {
	const a = charOffsetOf(range.startContainer, range.startOffset);
	const b = charOffsetOf(range.endContainer, range.endOffset);
	if (a == null || b == null || a === b) return null;
	return { start: Math.min(a, b), end: Math.max(a, b) };
}
