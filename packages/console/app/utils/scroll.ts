/** Where an element lands along one axis of its scroll container. */
export type ScrollAlign = "center" | "nearest";

/**
 * How a scroll moves: `instant` jumps; `glide` eases over a short, fixed
 * distance and time however far the target is (see {@link glide}).
 */
export type ScrollMotion = "instant" | "glide";

export interface ScrollWithinOptions {
	/** Vertical placement. */
	block: ScrollAlign;
	/** Horizontal placement; leaves the horizontal scroll alone when unset. */
	inline?: ScrollAlign;
	/** How the scroll moves; instant when unset. */
	motion?: ScrollMotion;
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
	const motion = options.motion ?? "instant";
	const vertical = scroller(el, root, "y");
	if (vertical)
		move(vertical, "y", offset("y", el, vertical, options.block), motion);
	if (options.inline) {
		const horizontal = scroller(el, root, "x");
		if (horizontal)
			move(
				horizontal,
				"x",
				offset("x", el, horizontal, options.inline),
				motion,
			);
	}
}

/**
 * The element that scrolls `el` vertically: its nearest ancestor, up to and
 * including `root`, that scrolls. Null when nothing between them scrolls.
 */
export function scrollContainer(
	el: HTMLElement,
	root: HTMLElement,
): HTMLElement | null {
	return scroller(el, root, "y");
}

type Axis = "x" | "y";

/** How long a glide takes (ms). */
const GLIDE_MS = 240;

/** The glide running on each container, per axis, so a new one replaces it. */
const glides: Record<Axis, WeakMap<HTMLElement, number>> = {
	x: new WeakMap(),
	y: new WeakMap(),
};

/** Scroll `container` by `delta` along `axis`, as `motion` asks. Reduced
 *  motion always jumps. */
function move(
	container: HTMLElement,
	axis: Axis,
	delta: number,
	motion: ScrollMotion,
) {
	cancelAnimationFrame(glides[axis].get(container) ?? 0);
	glides[axis].delete(container);
	if (!delta) return;
	const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (motion === "glide" && !reduced) glide(container, axis, delta);
	else setPosition(container, axis, position(container, axis) + delta);
}

/**
 * Ease `container` by `delta` along `axis`. A far target is jumped to until
 * half the container's size remains, which is then eased over, so a long jump
 * reads as the same short glide as a near one rather than crawling past
 * everything in between. Scrolling by hand mid-glide ends it.
 */
function glide(container: HTMLElement, axis: Axis, delta: number) {
	const size = axis === "y" ? container.clientHeight : container.clientWidth;
	const distance = Math.sign(delta) * Math.min(Math.abs(delta), size / 2);
	setPosition(container, axis, position(container, axis) + delta - distance);

	const from = position(container, axis);
	let last = from;
	const started = performance.now();
	const step = (now: number) => {
		// Moved by someone else since the last frame: leave it there.
		if (Math.abs(position(container, axis) - last) > 1) {
			glides[axis].delete(container);
			return;
		}
		const progress = Math.min(1, (now - started) / GLIDE_MS);
		last = from + distance * easeOut(progress);
		setPosition(container, axis, last);
		if (progress < 1) glides[axis].set(container, requestAnimationFrame(step));
		else glides[axis].delete(container);
	};
	glides[axis].set(container, requestAnimationFrame(step));
}

/** Fast at first, settling into place. */
function easeOut(progress: number): number {
	return 1 - (1 - progress) ** 3;
}

function position(container: HTMLElement, axis: Axis): number {
	return axis === "y" ? container.scrollTop : container.scrollLeft;
}

function setPosition(container: HTMLElement, axis: Axis, value: number) {
	if (axis === "y") container.scrollTop = value;
	else container.scrollLeft = value;
}

/** The nearest ancestor of `el`, up to and including `root`, that scrolls on
 *  `axis`. */
function scroller(
	el: HTMLElement,
	root: HTMLElement,
	axis: Axis,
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
	axis: Axis,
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
