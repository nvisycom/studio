import { utf8Length } from "./shared";

/**
 * DOCX source-span helpers for the entity model.
 *
 * A detection addresses its value by a raw-source byte range (a `SourceRef`)
 * into a DOCX part (usually `word/document.xml`). These helpers describe that
 * model and reconstruct an entity's matched text from the raw part bytes —
 * independent of how the document is *rendered* (SuperDoc renders the preview;
 * see DocxView).
 */

/**
 * A raw-source byte range from a detection (a `SourceRef`), flattened to plain
 * offsets. `part` names the container file the bytes index (for DOCX, usually
 * `word/document.xml`); absent for a single-file source.
 */
export interface DocxSourceRef {
	part?: string;
	start: number;
	end: number;
}

/**
 * DOCX parts that render as visible page text (so their entities are locatable):
 * the main document body, plus headers, footers, and foot/endnotes. Other parts
 * (`.rels`, styles, metadata) are not visible body text. `word/document.xml` is
 * the common case.
 */
export function isRenderedDocxPart(part: string | undefined): boolean {
	if (!part) return true; // no part = single-file source = the document body
	return (
		part === "word/document.xml" ||
		/^word\/(header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(part)
	);
}

/**
 * An entity's matched text from its raw-source byte ranges. In a part the
 * document renders (its body, headers, notes) it's the run text those bytes
 * hold (see {@link runTextIn}), so a range over markup reads as nothing and an
 * escape as its char; in any other part (`.rels` hyperlink targets, document
 * properties) it's the bytes themselves. `parts` maps a part name to its raw
 * bytes; a ref with no `part` is `word/document.xml`. "" when no part bytes are
 * available.
 */
export function docxMatchedText(
	parts: Map<string, Uint8Array>,
	refs: DocxSourceRef[],
): string {
	const decoder = new TextDecoder();
	let out = "";
	for (const ref of refs) {
		const name = ref.part ?? "word/document.xml";
		const bytes = parts.get(name);
		if (!bytes) continue;
		out += isRenderedDocxPart(name)
			? runTextIn(runTextIndex(bytes), [ref]).text
			: decoder.decode(bytes.subarray(ref.start, ref.end));
	}
	return out;
}

// Each part's run-text index, built once per part's bytes.
const RUN_TEXT = new WeakMap<Uint8Array, IndexedParagraph[]>();

/** A part's run-text index (see {@link indexRunText}), built once and kept. */
export function runTextIndex(part: Uint8Array): IndexedParagraph[] {
	let index = RUN_TEXT.get(part);
	if (!index) {
		index = indexRunText(part);
		RUN_TEXT.set(part, index);
	}
	return index;
}

// The five XML entities and numeric character references, as their chars.
const XML_ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
};
function decodeEntity(name: string): string | null {
	if (name.startsWith("#x"))
		return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
	if (name.startsWith("#"))
		return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
	return XML_ENTITIES[name] ?? null;
}

/**
 * One char of a paragraph: a char of its run text with the raw bytes that hold
 * it, or a tab or line break (`bytes` null), which an editor counts as one
 * unit of the paragraph's text but draws rather than holds as run text.
 */
interface VisibleChar {
	text: string;
	/** Raw byte range in the part; null for a tab or line break. */
	bytes: { start: number; end: number } | null;
}

/** A char that's run text, with its bytes (not a tab or a break). */
type RunChar = VisibleChar & { bytes: { start: number; end: number } };
const isRunChar = (char: VisibleChar): char is RunChar => char.bytes != null;

/**
 * A paragraph's text, char by char: the text of its `<w:t>` runs, and a tab or
 * line break for each `<w:tab/>`, `<w:br/>`, or `<w:cr/>` in a run (not a tab
 * stop of its properties). Deleted text, field codes, and the text of a nested
 * paragraph (a text box's) aren't its own.
 */
function visibleChars(
	xml: string,
	bounds: { start: number; end: number },
	byteBase: number,
): VisibleChar[] {
	const chars: VisibleChar[] = [];
	const tag = /<(\/?)(w:[A-Za-z]+)\b([^>]*?)(\/?)>/g;
	tag.lastIndex = bounds.start;
	let depth = 0;
	// Inside the paragraph's tab stops, a `<w:tab/>` is a stop, not a tab.
	let inTabStops = false;
	// The byte offset of `xml[at]`, carried forward as the walk advances.
	let at = bounds.start;
	let bytes = byteBase;
	const advanceTo = (index: number) => {
		bytes += utf8Length(xml.slice(at, index));
		at = index;
	};
	for (let m = tag.exec(xml); m && m.index < bounds.end; m = tag.exec(xml)) {
		const [whole, closing, name, , selfClosing] = m;
		if (name === "w:p") {
			if (closing) depth--;
			else if (!selfClosing) depth++;
			continue;
		}
		if (depth !== 1) continue;
		if (name === "w:tabs") {
			inTabStops = !closing && !selfClosing;
			continue;
		}
		if (
			!closing &&
			!inTabStops &&
			(name === "w:tab" || name === "w:br" || name === "w:cr")
		) {
			chars.push({ text: name === "w:tab" ? "\t" : "\n", bytes: null });
			continue;
		}
		if (name !== "w:t" || closing || selfClosing) continue;
		const textStart = m.index + whole.length;
		const textEnd = xml.indexOf("</w:t>", textStart);
		if (textEnd < 0) break;
		advanceTo(textStart);
		// `bytes` now counts up to `xml[i]`, char by char.
		for (let i = textStart; i < textEnd; ) {
			let text: string;
			let length: number;
			if (xml[i] === "&") {
				const semi = xml.indexOf(";", i);
				const decoded = semi > i ? decodeEntity(xml.slice(i + 1, semi)) : null;
				text = decoded ?? "&";
				length = decoded ? semi + 1 - i : 1;
			} else {
				const code = xml.codePointAt(i)!;
				text = String.fromCodePoint(code);
				length = text.length;
			}
			const width = utf8Length(xml.slice(i, i + length));
			chars.push({ text, bytes: { start: bytes, end: bytes + width } });
			bytes += width;
			i += length;
		}
		at = textEnd;
		tag.lastIndex = textEnd + "</w:t>".length;
	}
	return chars;
}

/**
 * A range of a paragraph's visible text, as the raw byte ranges of the part's
 * XML that hold it: one per `<w:t>` it runs through, so a mark across runs
 * (a word half bold) keeps each run's own bytes. The paragraph is found by its
 * `w14:paraId`, and the range counts UTF-16 units of the visible text (see
 * {@link visibleChars}), as an editor's paragraph offsets do. Null when the
 * paragraph isn't in the part or the range isn't in it; the text the bytes
 * hold comes back too, so a caller can check it's what was selected.
 */
export function paragraphByteRanges(
	part: Uint8Array,
	paraId: string,
	range: { start: number; end: number },
): { ranges: { start: number; end: number }[]; text: string } | null {
	const paragraph = runTextIndex(part).find((p) => p.paraId === paraId);
	if (!paragraph) return null;
	const placed = charsIn(paragraph.run, range.start, range.end);
	return placed.ranges.length ? placed : null;
}

// The run chars of a paragraph from UTF-16 unit `from` to `to` of its run text,
// as their text and their raw bytes, adjacent bytes joined into one range.
function charsIn(
	run: RunChar[],
	from: number,
	to: number,
): { ranges: { start: number; end: number }[]; text: string } {
	const ranges: { start: number; end: number }[] = [];
	let text = "";
	let unit = 0;
	for (const char of run) {
		const at = unit;
		unit += char.text.length;
		if (at < from || unit > to) continue;
		text += char.text;
		const last = ranges.at(-1);
		if (last && last.end === char.bytes.start) last.end = char.bytes.end;
		else ranges.push({ ...char.bytes });
	}
	if (unit < to) return { ranges: [], text: "" };
	return { ranges, text };
}

// Every paragraph's bounds in the part, in document order (a nested one, a
// text box's, after the one holding it opens).
function allParagraphBounds(xml: string): { start: number; end: number }[] {
	const out: { start: number; end: number }[] = [];
	const open: number[] = [];
	const tag = /<(\/?)w:p(?=[\s>/])([^>]*?)(\/?)>/g;
	for (let m = tag.exec(xml); m; m = tag.exec(xml)) {
		if (m[1]) {
			const start = open.pop();
			if (start != null) out.push({ start, end: m.index + m[0].length });
		} else if (!m[3]) open.push(m.index);
	}
	return out.sort((a, b) => a.start - b.start);
}

/**
 * The `occurrence`-th (0-based) time `text` appears in the part's visible text,
 * as the raw byte ranges holding it (see {@link paragraphByteRanges}). Each
 * paragraph is searched on its own, in document order, as an editor's text
 * search counts matches; null when there aren't that many.
 */
export function occurrenceByteRanges(
	part: Uint8Array,
	text: string,
	occurrence: number,
): { start: number; end: number }[] | null {
	if (!text) return null;
	let seen = 0;
	for (const paragraph of runTextIndex(part)) {
		const flat = paragraph.runText;
		for (
			let at = flat.indexOf(text);
			at >= 0;
			at = flat.indexOf(text, at + 1)
		) {
			if (seen++ !== occurrence) continue;
			const { ranges } = charsIn(paragraph.run, at, at + text.length);
			return ranges.length ? ranges : null;
		}
	}
	return null;
}

/** A paragraph's part of a selection: its block id and the range of its text. */
export interface PaintedSegment {
	blockId: string;
	range: { start: number; end: number };
}

/** A selection in an editor's painted pages, by paragraph. */
export interface PaintedSelection {
	/** The part the paragraphs are in (`word/document.xml`, a header's). */
	part: string;
	/** The story they're in: `body`, or a header or footer's (`header:rId10`). */
	story: string;
	/** Whether the paragraphs carry Word's own ids (`w14:paraId`). */
	wordIds: boolean;
	segments: PaintedSegment[];
}

const FRAGMENT = ".superdoc-fragment[data-block-id]";
const TEXT_RUN = ".superdoc-text-run";

// Every text node of a paragraph's runs, across the fragments it's painted in
// (a paragraph split over pages), in order.
function paragraphTexts(root: ParentNode, blockId: string): Text[] {
	const texts: Text[] = [];
	for (const fragment of root.querySelectorAll(
		`${FRAGMENT}[data-block-id="${CSS.escape(blockId)}"]`,
	))
		for (const run of fragment.querySelectorAll(TEXT_RUN)) {
			const walker = document.createTreeWalker(run, NodeFilter.SHOW_TEXT);
			for (let node = walker.nextNode(); node; node = walker.nextNode())
				texts.push(node as Text);
		}
	return texts;
}

// How far into the paragraph's text a selection boundary falls: the length of
// the text before it.
function offsetIn(texts: Text[], node: Node, offset: number): number {
	const point = document.createRange();
	point.setStart(node, offset);
	let chars = 0;
	for (const text of texts) {
		if (text === node) return chars + offset;
		// This text ends at or before the boundary: all of it comes first.
		if (point.comparePoint(text, text.length) > 0) break;
		chars += text.length;
	}
	return chars;
}

/**
 * A selection in SuperDoc's painted pages, by paragraph: which block each part
 * of it is in, and the range of that paragraph's run text it covers. Each
 * painted paragraph names its block (Word's `w14:paraId` when the document has
 * them), its story, and its part, so the selection is placed from the page
 * itself. Null when it isn't in painted text or spans parts.
 */
export function paintedSelection(
	root: ParentNode,
	range: Range,
): PaintedSelection | null {
	const fragmentOf = (node: Node) =>
		(node.nodeType === Node.TEXT_NODE
			? node.parentElement
			: (node as Element)
		)?.closest<HTMLElement>(FRAGMENT) ?? null;
	const first = fragmentOf(range.startContainer);
	const last = fragmentOf(range.endContainer);
	if (!first || !last) return null;
	const blocks: HTMLElement[] = [];
	for (const fragment of root.querySelectorAll<HTMLElement>(FRAGMENT))
		if (
			range.intersectsNode(fragment) &&
			!blocks.some((b) => b.dataset.blockId === fragment.dataset.blockId)
		)
			blocks.push(fragment);
	const anchor = (fragment: HTMLElement): string | null => {
		try {
			return JSON.parse(fragment.dataset.sourceAnchor ?? "")?.sourceRef
				?.partUri;
		} catch {
			return null;
		}
	};
	const part = anchor(first);
	if (!part || blocks.some((b) => anchor(b) !== part)) return null;
	const segments = blocks.map((fragment) => {
		const blockId = fragment.dataset.blockId!;
		const texts = paragraphTexts(root, blockId);
		const length = texts.reduce((n, t) => n + t.length, 0);
		const start =
			blockId === first.dataset.blockId
				? offsetIn(texts, range.startContainer, range.startOffset)
				: 0;
		const end =
			blockId === last.dataset.blockId
				? offsetIn(texts, range.endContainer, range.endOffset)
				: length;
		return { blockId, range: { start, end } };
	});
	return {
		part: part.replace(/^\//, ""),
		story: first.dataset.layoutStory ?? "body",
		wordIds: blocks.every((b) => b.dataset.paraId === b.dataset.blockId),
		segments: segments.filter((s) => s.range.end > s.range.start),
	};
}

/** One paragraph of a part, as its run text: Word's id, and each char's bytes. */
export interface IndexedParagraph {
	/** Word's `w14:paraId`, when the document has them. */
	paraId?: string;
	/** Every char, tabs and breaks included (an editor's units). */
	chars: VisibleChar[];
	/** Just its run text's chars, and that text. */
	run: RunChar[];
	runText: string;
	/** The raw bytes its run text spans, first to last; null with none. */
	bytes: { start: number; end: number } | null;
}

/**
 * Every paragraph of a part as its run text (see {@link visibleChars}), in
 * document order, each char with the raw bytes that hold it: built once per
 * part, it answers which text a raw byte range holds and where that text sits
 * in its paragraphs.
 */
export function indexRunText(part: Uint8Array): IndexedParagraph[] {
	const xml = new TextDecoder().decode(part);
	const out: IndexedParagraph[] = [];
	// The byte offset of `xml[at]`, carried forward: paragraphs come in order.
	let at = 0;
	let bytes = 0;
	for (const bounds of allParagraphBounds(xml)) {
		bytes += utf8Length(xml.slice(at, bounds.start));
		at = bounds.start;
		const open = xml.slice(bounds.start, xml.indexOf(">", bounds.start));
		const paraId = /\bw14:paraId="([^"]+)"/.exec(open)?.[1];
		const chars = visibleChars(xml, bounds, bytes);
		const run = chars.filter(isRunChar);
		const first = run[0];
		const last = run.at(-1);
		out.push({
			...(paraId ? { paraId } : {}),
			chars,
			run,
			runText: run.map((c) => c.text).join(""),
			bytes:
				first && last
					? { start: first.bytes.start, end: last.bytes.end }
					: null,
		});
	}
	return out;
}

/**
 * The run text raw byte ranges hold, and where it sits: a range of each
 * paragraph's text it covers (for a paragraph with Word's id), counted as an
 * editor counts it, tabs and breaks included. Bytes that hold no run text
 * (markup, an attribute) contribute nothing.
 */
export function runTextIn(
	index: IndexedParagraph[],
	ranges: { start: number; end: number }[],
): { text: string; segments: PaintedSegment[] } {
	let text = "";
	const segments: PaintedSegment[] = [];
	const inside = (b: { start: number; end: number }) =>
		ranges.some((r) => b.start >= r.start && b.end <= r.end);
	const lo = Math.min(...ranges.map((r) => r.start));
	const hi = Math.max(...ranges.map((r) => r.end));
	for (const paragraph of index) {
		const span = paragraph.bytes;
		if (!span || span.end <= lo || span.start >= hi) continue;
		let unit = 0;
		let start = -1;
		let end = -1;
		for (const char of paragraph.chars) {
			if (char.bytes && inside(char.bytes)) {
				text += char.text;
				if (start < 0) start = unit;
				end = unit + char.text.length;
			}
			unit += char.text.length;
		}
		if (start >= 0 && paragraph.paraId)
			segments.push({ blockId: paragraph.paraId, range: { start, end } });
	}
	return { text, segments };
}

// The open file's zip entries: one file is open at a time, so only its are kept.
let openParts: {
	url: string;
	parts: Promise<Map<string, Uint8Array>>;
} | null = null;

/**
 * A DOCX file's zip entries by name, read once per file (by its URL) and
 * shared by whoever asks: the same bytes, so what's built from them (a
 * part's run-text index) is built once too. A failed read is forgotten, so
 * asking again retries.
 */
export function docxParts(url: string): Promise<Map<string, Uint8Array>> {
	if (openParts?.url !== url) {
		const parts = (async () => {
			const [{ default: JSZip }, buffer] = await Promise.all([
				import("jszip"),
				fetch(url).then((response) => response.arrayBuffer()),
			]);
			const zip = await JSZip.loadAsync(buffer);
			const out = new Map<string, Uint8Array>();
			await Promise.all(
				Object.values(zip.files)
					.filter((file) => !file.dir)
					.map(async (file) =>
						out.set(file.name, await file.async("uint8array")),
					),
			);
			return out;
		})();
		parts.catch(() => {
			if (openParts?.parts === parts) openParts = null;
		});
		openParts = { url, parts };
	}
	return openParts.parts;
}

// Each file's header and footer ids, worked out once per file's entries.
const REF_IDS = new WeakMap<Map<string, Uint8Array>, Map<string, string>>();

/**
 * Each header and footer part by the relationship id the body names it by
 * (`word/header1.xml` → `rId10`), from the body's relationships: an editor
 * addresses a header or footer story by that id.
 */
export function headerFooterRefIds(
	parts: Map<string, Uint8Array>,
): Map<string, string> {
	const known = REF_IDS.get(parts);
	if (known) return known;
	const out = new Map<string, string>();
	REF_IDS.set(parts, out);
	const rels = parts.get("word/_rels/document.xml.rels");
	if (!rels) return out;
	const xml = new TextDecoder().decode(rels);
	for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
		const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
		const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
		if (id && target && /^(header|footer)\d*\.xml$/.test(target))
			out.set(`word/${target}`, id);
	}
	return out;
}
