/** Where an element lands along one axis of its scroll container. */
export type ScrollAlign = "center" | "nearest";

export interface ScrollWithinOptions {
	/** Vertical placement. */
	block: ScrollAlign;
	/** Horizontal placement; leaves the horizontal scroll alone when unset. */
	inline?: ScrollAlign;
	behavior?: ScrollBehavior;
}

/**
 * Scroll `el` into view inside `root`, moving only the containers between them
 * that actually scroll.
 *
 * `Element.scrollIntoView` scrolls every ancestor that can scroll, up to the
 * document, including `overflow: hidden` layout containers, so revealing an
 * element in a nested pane shifts the whole app shell. This stops at `root`.
 */
export function scrollWithin(
	el: HTMLElement,
	root: HTMLElement,
	options: ScrollWithinOptions,
): void {
	const vertical = scroller(el, root, "y");
	if (vertical) {
		const top = offset("y", el, vertical, options.block);
		if (top) vertical.scrollBy({ top, behavior: options.behavior });
	}
	if (options.inline) {
		const horizontal = scroller(el, root, "x");
		if (horizontal) {
			const left = offset("x", el, horizontal, options.inline);
			if (left) horizontal.scrollBy({ left, behavior: options.behavior });
		}
	}
}

/** The nearest ancestor of `el`, up to and including `root`, that scrolls on
 *  `axis`. */
function scroller(
	el: HTMLElement,
	root: HTMLElement,
	axis: "x" | "y",
): HTMLElement | null {
	for (let node = el.parentElement; node; node = node.parentElement) {
		const style = getComputedStyle(node);
		const overflow = axis === "y" ? style.overflowY : style.overflowX;
		const overflows =
			axis === "y"
				? node.scrollHeight > node.clientHeight
				: node.scrollWidth > node.clientWidth;
		if (overflows && (overflow === "auto" || overflow === "scroll"))
			return node;
		if (node === root) return null;
	}
	return null;
}

/** How far `container` must scroll on `axis` to place `el` as `align` asks. */
function offset(
	axis: "x" | "y",
	el: HTMLElement,
	container: HTMLElement,
	align: ScrollAlign,
): number {
	const target = el.getBoundingClientRect();
	const frame = container.getBoundingClientRect();
	const start =
		axis === "y"
			? frame.top + container.clientTop
			: frame.left + container.clientLeft;
	const size = axis === "y" ? container.clientHeight : container.clientWidth;
	const from = axis === "y" ? target.top : target.left;
	const length = axis === "y" ? target.height : target.width;

	if (align === "center") return from + length / 2 - (start + size / 2);
	// Nearest: move just enough to show it, its start first when it doesn't fit.
	if (from < start || length > size) return from - start;
	if (from + length > start + size) return from + length - (start + size);
	return 0;
}
