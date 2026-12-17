import type { PDFPageProxy } from "pdfjs-dist";
import type { UnitBoundingBox } from "@nvisy/sdk/datatypes";

/**
 * PDF glyph geometry, for reading a detected entity's value off the page.
 *
 * A PDF entity carries no matched value: the audit never holds withheld text,
 * and its span indexes text only the engine kept. It does carry the boxes of the
 * glyphs it matched, computed from the page's text drawing. Replaying that same
 * drawing gives each glyph's own box, so the glyphs inside an entity's boxes are
 * the ones it matched, and their text is its value.
 */

/**
 * A glyph a page draws, in page-normalized coordinates (0..1, top-left). Only
 * glyphs with ink: word spaces are left out, as a value's spaces are placed by
 * its length (see {@link glyphValue}).
 */
export interface PdfGlyph {
	/** The text the glyph stands for. */
	text: string;
	/** Its centre: mid-advance, and low in the em, where every glyph has ink. */
	x: number;
	y: number;
	/** Its advance's left and right edges. */
	left: number;
	right: number;
}

/** pdf.js's operator ids (its `OPS` export). */
type Ops = Record<string, number>;
type Matrix = [number, number, number, number, number, number];
/** A box on the page in viewport units: left, top, right, bottom. */
type Box = [number, number, number, number];

/** A glyph in a `showText` operand, as pdf.js decodes it. */
interface DecodedGlyph {
	unicode?: string;
	width?: number;
	isSpace?: boolean;
}

/** A font as pdf.js resolves it, for the parts the text model needs. */
interface DecodedFont {
	fontMatrix?: number[];
	vertical?: boolean;
}

/** The text state the page's operators set, per the PDF text model. */
interface TextState {
	matrix: Matrix;
	/** The pen's position within the text matrix, and the line's start. */
	x: number;
	y: number;
	lineX: number;
	lineY: number;
	font: DecodedFont | null;
	size: number;
	/** A negative font size flips the glyphs; the advance runs the same way. */
	direction: number;
	charSpacing: number;
	wordSpacing: number;
	hScale: number;
	leading: number;
	rise: number;
}

/** The graphics state a save keeps and a restore brings back. */
interface GraphicsState {
	transform: Matrix;
	/** The clip's bounds, or none while nothing clips. */
	clip: Box | null;
	text: TextState;
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const FONT_MATRIX: Matrix = [0.001, 0, 0, 0.001, 0, 0];

function multiply(m: Matrix, n: readonly number[]): Matrix {
	const [n0 = 0, n1 = 0, n2 = 0, n3 = 0, n4 = 0, n5 = 0] = n;
	return [
		m[0] * n0 + m[2] * n1,
		m[1] * n0 + m[3] * n1,
		m[0] * n2 + m[2] * n3,
		m[1] * n2 + m[3] * n3,
		m[0] * n4 + m[2] * n5 + m[4],
		m[1] * n4 + m[3] * n5 + m[5],
	];
}

/** A matrix operand, which pdf.js passes either as its six numbers or wrapped. */
function matrixOf(args: readonly unknown[]): Matrix {
	return Array.from(
		(args.length === 6 ? args : args[0]) as ArrayLike<number>,
	) as Matrix;
}

function apply(m: Matrix, x: number, y: number): [number, number] {
	return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** A user-space rectangle's bounds on the page, through `m`. */
function bounds(m: Matrix, rect: ArrayLike<number>): Box {
	const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = Array.from(rect);
	const corners = [
		apply(m, x0, y0),
		apply(m, x1, y1),
		apply(m, x0, y1),
		apply(m, x1, y0),
	];
	const xs = corners.map(([x]) => x);
	const ys = corners.map(([, y]) => y);
	return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function intersect(a: Box | null, b: Box): Box {
	if (!a) return b;
	return [
		Math.max(a[0], b[0]),
		Math.max(a[1], b[1]),
		Math.min(a[2], b[2]),
		Math.min(a[3], b[3]),
	];
}

/**
 * The glyphs a page draws, by replaying its operators the way pdf.js's own
 * canvas renderer places text: the graphics state stack and form XObjects for
 * the transform and clip, then the text matrix, spacing, scaling, rise, and
 * each glyph's advance.
 *
 * A glyph is drawn when no clip hides it, whatever its render mode: invisible
 * text that isn't clipped away (an OCR layer over a scan) is where the engine
 * places entities too. A clip counts by its bounds, which is what an entity's
 * boxes can tell apart.
 */
export async function pageGlyphs(
	page: PDFPageProxy,
	ops: Ops,
): Promise<PdfGlyph[]> {
	const viewport = page.getViewport({ scale: 1 });
	const toPage = viewport.transform as Matrix;
	const { fnArray, argsArray } = await page.getOperatorList();
	const glyphs: PdfGlyph[] = [];

	let state: GraphicsState = {
		transform: IDENTITY,
		clip: null,
		text: {
			matrix: IDENTITY,
			x: 0,
			y: 0,
			lineX: 0,
			lineY: 0,
			font: null,
			size: 0,
			direction: 1,
			charSpacing: 0,
			wordSpacing: 0,
			hScale: 1,
			leading: 0,
			rise: 0,
		},
	};
	const stack: GraphicsState[] = [];
	const save = () => stack.push({ ...state, text: { ...state.text } });
	const restore = () => {
		state = stack.pop() ?? state;
	};
	// A clip operator marks the next path as the new clip.
	let clipsNextPath = false;

	const nextLine = () => {
		const text = state.text;
		text.x = text.lineX;
		text.lineY -= text.leading;
		text.y = text.lineY;
	};
	const moveText = (x: number, y: number) => {
		const text = state.text;
		text.lineX += x;
		text.lineY += y;
		text.x = text.lineX;
		text.y = text.lineY;
	};

	const show = (operand: readonly (DecodedGlyph | number | null)[]) => {
		const text = state.text;
		const font = text.font;
		if (!font || text.size === 0) return;
		const advanceScale =
			text.size * ((font.fontMatrix ?? FONT_MATRIX)[0] ?? 0.001);
		const hScale = text.hScale * text.direction;
		const origin = multiply(multiply(toPage, state.transform), [
			...text.matrix.slice(0, 4),
			...apply(text.matrix, text.x, text.y + text.rise),
		]);
		const clip = state.clip;
		let advance = 0;
		for (const glyph of operand) {
			if (typeof glyph === "number") {
				// A TJ adjustment, in thousandths of the font size, against the
				// advance (with it, for vertical text).
				advance += ((font.vertical ? 1 : -1) * glyph * text.size) / 1000;
				continue;
			}
			if (!glyph) continue;
			const width = (glyph.width ?? 0) * advanceScale;
			const spacing = (glyph.isSpace ? text.wordSpacing : 0) + text.charSpacing;
			const ink = !glyph.isSpace && !!glyph.unicode?.trim();
			if (!font.vertical && ink) {
				const left = advance * hScale;
				const right = (advance + width) * hScale;
				const [x0] = apply(origin, left, 0);
				const [x1] = apply(origin, right, 0);
				const [x, y] = apply(origin, (left + right) / 2, text.size * 0.3);
				const shown =
					!clip ||
					(x >= clip[0] && x <= clip[2] && y >= clip[1] && y <= clip[3]);
				if (shown)
					glyphs.push({
						text: glyph.unicode ?? "",
						x: x / viewport.width,
						y: y / viewport.height,
						left: Math.min(x0, x1) / viewport.width,
						right: Math.max(x0, x1) / viewport.width,
					});
			}
			advance += width + spacing * (font.vertical ? 1 : text.direction);
		}
		if (font.vertical) text.y -= advance;
		else text.x += advance * hScale;
	};

	for (let i = 0; i < fnArray.length; i++) {
		const args = argsArray[i];
		const text = state.text;
		switch (fnArray[i]) {
			case ops.save:
				save();
				break;
			case ops.paintFormXObjectBegin:
				// A form draws in its own matrix, inside a saved state.
				save();
				if (args?.[0])
					state.transform = multiply(state.transform, matrixOf([args[0]]));
				break;
			case ops.restore:
			case ops.paintFormXObjectEnd:
				restore();
				break;
			case ops.transform:
				state.transform = multiply(state.transform, matrixOf(args));
				break;
			case ops.clip:
			case ops.eoClip:
				clipsNextPath = true;
				break;
			case ops.constructPath: {
				// Its operands end with the path's bounds in user space.
				const pathBounds = args?.[2];
				if (clipsNextPath && pathBounds)
					state.clip = intersect(
						state.clip,
						bounds(multiply(toPage, state.transform), pathBounds),
					);
				clipsNextPath = false;
				break;
			}
			case ops.beginText:
				text.matrix = IDENTITY;
				text.x = text.y = text.lineX = text.lineY = 0;
				break;
			case ops.setTextMatrix:
				text.matrix = matrixOf(args);
				text.x = text.y = text.lineX = text.lineY = 0;
				break;
			case ops.setFont:
				text.font = page.commonObjs.has(args[0])
					? (page.commonObjs.get(args[0]) as DecodedFont)
					: null;
				text.size = Math.abs(args[1]);
				text.direction = args[1] < 0 ? -1 : 1;
				break;
			case ops.moveText:
				moveText(args[0], args[1]);
				break;
			case ops.setLeadingMoveText:
				text.leading = -args[1];
				moveText(args[0], args[1]);
				break;
			case ops.nextLine:
				nextLine();
				break;
			case ops.setCharSpacing:
				text.charSpacing = args[0];
				break;
			case ops.setWordSpacing:
				text.wordSpacing = args[0];
				break;
			case ops.setHScale:
				text.hScale = args[0] / 100;
				break;
			case ops.setLeading:
				text.leading = args[0];
				break;
			case ops.setTextRise:
				text.rise = args[0];
				break;
			case ops.showText:
			case ops.showSpacedText:
				show(args[0]);
				break;
			case ops.nextLineShowText:
				nextLine();
				show(args[0]);
				break;
			case ops.nextLineSetSpacingShowText:
				text.wordSpacing = args[0];
				text.charSpacing = args[1];
				nextLine();
				show(args[2]);
				break;
		}
	}
	return glyphs;
}

const encoder = new TextEncoder();

/**
 * An entity's value from the glyphs inside its boxes, each box's in reading
 * order. Its span's byte length says how many word spaces it holds beyond its
 * glyphs: they go in the widest gaps, which a new box always is. A reading that
 * can't match the length is no value at all rather than a wrong one.
 */
export function glyphValue(
	glyphs: readonly PdfGlyph[] | undefined,
	rects: readonly UnitBoundingBox[],
	byteLength: number,
): string | undefined {
	if (!glyphs?.length || !rects.length) return undefined;
	const texts: string[] = [];
	// Where a space could go: before `texts[at]`, by how wide the gap there is.
	const gaps: { at: number; width: number }[] = [];
	for (const rect of rects) {
		const inside = glyphs
			.filter(
				(g) =>
					g.x >= rect.x &&
					g.x <= rect.x + rect.width &&
					g.y >= rect.y &&
					g.y <= rect.y + rect.height,
			)
			.sort((a, b) => a.x - b.x);
		inside.forEach((glyph, i) => {
			const previous = inside[i - 1];
			if (previous)
				gaps.push({ at: texts.length, width: glyph.left - previous.right });
			else if (texts.length)
				gaps.push({ at: texts.length, width: Number.POSITIVE_INFINITY });
			texts.push(glyph.text);
		});
	}
	const spaces = byteLength - encoder.encode(texts.join("")).length;
	if (!texts.length || spaces < 0 || spaces > gaps.length) return undefined;
	const spaced = new Set(
		gaps
			.sort((a, b) => b.width - a.width)
			.slice(0, spaces)
			.map((gap) => gap.at),
	);
	return texts.map((text, i) => (spaced.has(i) ? ` ${text}` : text)).join("");
}

/** Where a selection lies on one page: the boxes the page draws it in. */
export interface PageMark {
	/** 1-based page number. */
	page: number;
	/** Page-normalized boxes (0..1, top left), one per line it runs across. */
	rects: UnitBoundingBox[];
	/** The selected text on this page. */
	text: string;
}

// The selected part of one text node, or null when the range doesn't reach it.
function selectedPart(range: Range, node: Text): Range | null {
	if (!range.intersectsNode(node)) return null;
	const start = node === range.startContainer ? range.startOffset : 0;
	const end = node === range.endContainer ? range.endOffset : node.length;
	if (end <= start) return null;
	const part = document.createRange();
	part.setStart(node, start);
	part.setEnd(node, end);
	return part;
}

// The text nodes a range covers, in document order.
function textNodesIn(range: Range): Text[] {
	const root = range.commonAncestorContainer;
	if (root.nodeType === Node.TEXT_NODE) return [root as Text];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const nodes: Text[] = [];
	for (let node = walker.nextNode(); node; node = walker.nextNode())
		nodes.push(node as Text);
	return nodes;
}

// Join a page's selected glyph-run boxes into one box per line. Boxes on a
// line share most of their height; on one line, a gap wider than a few
// glyphs (a column gutter, a table cell's padding) starts a new box, so the
// gap's own text isn't taken in.
function joinLines(boxes: DOMRect[]): DOMRect[] {
	const sorted = [...boxes].sort((a, b) => a.top - b.top || a.left - b.left);
	const joined: DOMRect[] = [];
	for (const box of sorted) {
		const last = joined.at(-1);
		const overlap = last
			? Math.min(last.bottom, box.bottom) - Math.max(last.top, box.top)
			: 0;
		const sameLine =
			!!last && overlap > 0.5 * Math.min(last.height, box.height);
		const gap = last ? box.left - last.right : 0;
		if (last && sameLine && gap < 2 * Math.max(last.height, box.height)) {
			const left = Math.min(last.left, box.left);
			const top = Math.min(last.top, box.top);
			joined[joined.length - 1] = new DOMRect(
				left,
				top,
				Math.max(last.right, box.right) - left,
				Math.max(last.bottom, box.bottom) - top,
			);
		} else joined.push(box);
	}
	return joined;
}

/**
 * A selection in pdf.js's text layer as the boxes each page draws it in. Only
 * text-layer text counts (the layer's runs lie over the glyphs they stand for);
 * each run's selected part is measured, the runs on a line are joined, and the
 * boxes are taken relative to their page, so they hold at any zoom. A
 * selection across pages gives a mark per page.
 */
export function pageMarks(range: Range): PageMark[] {
	const byPage = new Map<
		number,
		{ page: HTMLElement; boxes: DOMRect[]; text: string[] }
	>();
	for (const node of textNodesIn(range)) {
		const layer = node.parentElement?.closest(".textLayer");
		const page = layer?.closest<HTMLElement>(".page[data-page-number]");
		if (!page) continue;
		const part = selectedPart(range, node);
		if (!part) continue;
		const number = Number(page.dataset.pageNumber);
		let entry = byPage.get(number);
		if (!entry) {
			entry = { page, boxes: [], text: [] };
			byPage.set(number, entry);
		}
		for (const box of part.getClientRects())
			if (box.width > 0 && box.height > 0) entry.boxes.push(box);
		entry.text.push(part.toString());
	}
	const marks: PageMark[] = [];
	for (const [number, { page, boxes, text }] of byPage) {
		const frame = page.getBoundingClientRect();
		const clamp = (v: number) => Math.min(1, Math.max(0, v));
		const rects = joinLines(boxes).map((box) => {
			const x = clamp((box.left - frame.left) / frame.width);
			const y = clamp((box.top - frame.top) / frame.height);
			return {
				x,
				y,
				width: clamp((box.right - frame.left) / frame.width) - x,
				height: clamp((box.bottom - frame.top) / frame.height) - y,
			};
		});
		if (rects.length)
			marks.push({ page: number, rects, text: text.join(" ").trim() });
	}
	return marks.sort((a, b) => a.page - b.page);
}
