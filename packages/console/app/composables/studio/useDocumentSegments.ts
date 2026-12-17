import type { MaybeRefOrGetter } from "vue";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import {
	type FormattedText,
	type ParsedCsv,
	type Token,
	type TokenKind,
	formatCsv,
	formatJson,
	formatXml,
	parseCsv,
	resolveTabularSpan,
	tokenizeCsv,
	tokenizeJson,
	joinRuns,
	overlayRuns,
	tokenizeXml,
	utf8Length,
	utf8Width,
} from "#console/utils/preview";

/** A rendered run of text carrying its syntax color and any entity overlay. */
export interface Segment {
	text: string;
	kind: TokenKind | null;
	/**
	 * The innermost entity over this run: the shortest one covering it, so a
	 * finding nested in another stays reachable. It colours the run and is what
	 * a click focuses.
	 */
	entity: TextEntityView | null;
	/** Every entity over this run, `entity` included: what it anchors. */
	entityIds: string[];
	/**
	 * Whether every entity over this run is kept. One that's redacted still
	 * covers it, so a run is shown kept only when none is.
	 */
	suppressed: boolean;
	/** Whether the run before it on its line is highlighted too, so the two
	 *  read as one mark. */
	joinStart?: boolean;
	/** Whether the run after it on its line is highlighted too. */
	joinEnd?: boolean;
	/**
	 * Char offset of this segment's first character in the formatted text. For
	 * unformatted files (plain text) the formatted text equals the raw file, so
	 * this doubles as a document char offset — the basis for turning a reviewer's
	 * text selection into a byte-offset span.
	 */
	start: number;
}

/**
 * Turn a text file's raw content + detected entities into the data the studio
 * preview renders: the prettified text, per-line runs coloured by syntax and
 * flagged by entity, plus the parsed CSV grid.
 *
 * This owns the offset-heavy pipeline (formatting, byte→char mapping, span
 * reconciliation) so the component stays about view state. Extension drives the
 * behaviour: `json`/`xml` prettify + colour, `csv` parses to a grid, others
 * pass through as plain highlighted text.
 */
export function useDocumentSegments(inputs: {
	text: MaybeRefOrGetter<string | null>;
	entities: MaybeRefOrGetter<TextEntityView[]>;
	fileKind: MaybeRefOrGetter<string>;
}) {
	const rawText = computed(() => toValue(inputs.text));
	const entities = computed(() => toValue(inputs.entities));
	const fileKind = computed(() => toValue(inputs.fileKind));

	// Structured text (JSON/CSV) is prettified for reading. The formatter also
	// returns a raw-char → formatted-char map so entity highlights (offsets into
	// the RAW text) still land after reformatting; others pass through (identity).
	const formatted = computed<FormattedText>(() => {
		const text = rawText.value ?? "";
		switch (fileKind.value) {
			case "json":
				return formatJson(text);
			case "xml":
				return formatXml(text);
			case "csv":
				return formatCsv(text);
			default:
				return { text, map: [] };
		}
	});

	// Syntax-color tokens over the formatted text (JSON + XML + CSV).
	const tokens = computed<Token[]>(() => {
		switch (fileKind.value) {
			case "json":
				return tokenizeJson(formatted.value.text);
			case "xml":
				return tokenizeXml(formatted.value.text);
			case "csv":
				return tokenizeCsv(formatted.value.text);
			default:
				return [];
		}
	});

	// Parsed CSV (grid + per-cell flat ranges), for placing tabular entities.
	const parsedCsv = computed<ParsedCsv | null>(() =>
		fileKind.value === "csv" ? parseCsv(formatted.value.text) : null,
	);

	// Entity offsets are UTF-8 *byte* positions; JS strings are UTF-16. Build a
	// byte→char-index map over the RAW text so spans resolve to the right code
	// units before being remapped onto the formatted text.
	// Built only when there are entities to place; it doesn't depend on which.
	const hasEntities = computed(() => entities.value.length > 0);
	const byteToChar = computed<number[] | null>(() => {
		const text = rawText.value;
		if (!text || !hasEntities.value) return null;
		const map: number[] = [];
		let byte = 0;
		for (let i = 0; i < text.length; i++) {
			const codePoint = text.codePointAt(i)!;
			const width = utf8Width(codePoint);
			const isSurrogatePair = codePoint > 0xffff;
			for (let b = 0; b < width; b++) map[byte + b] = i;
			byte += width;
			if (isSurrogatePair) i++; // skip the low surrogate
		}
		map[byte] = text.length; // end sentinel
		return map;
	});

	// Resolve entity spans onto the formatted text.
	// - Text/JSON entities are document byte offsets into the shown text: byte →
	//   raw char (byteMap) → formatted char (the formatter's raw→formatted map).
	// - XML entities' `range` indexes the *decoded* stream (entities resolved),
	//   which differs from the raw text we show, so we use the `source` byte span
	//   into the raw file instead — same as DOCX.
	// - Tabular (CSV) entities are byte offsets *within a cell*: from the cell's
	//   content start, advance by the byte offset converted to a char index.
	// An entity resolved to a concrete char span in the shown text.
	type PlacedSpan = { e: TextEntityView; start: number; end: number };

	// A byte range in the shown raw file.
	type ByteRange = { start: number; end: number };

	const entitySpans = computed(() => {
		const byteMap = byteToChar.value;
		const csv = parsedCsv.value;
		const fmtMap = formatted.value.map;
		const toFormatted = (rawChar: number | undefined) =>
			rawChar == null ? undefined : fmtMap.length ? fmtMap[rawChar] : rawChar;
		const rawByteSpan = (startByte: number, endByte: number) => ({
			start: toFormatted(byteMap?.[startByte]),
			end: toFormatted(byteMap?.[endByte]),
		});

		const resolve = (e: TextEntityView): { start?: number; end?: number } => {
			// Tabular: byte offsets within a cell → flat char range (csv helper).
			if (e.cell) {
				if (!csv) return {};
				return (
					resolveTabularSpan(csv, e.cell.row, e.cell.column, e.start, e.end) ??
					{}
				);
			}
			if (!byteMap) return {};
			// XML (and any text with source refs): the entity's `range` indexes the
			// decoded stream, but we show the raw file, so use the single-file source
			// byte span instead (a `.part`-tagged ref belongs to another container).
			const ref = e.sourceRefs?.find((r) => !r.part);
			if (ref) return rawByteSpan(ref.start, ref.end);
			// Plain text / JSON: decoded == raw, so the location range applies.
			return rawByteSpan(e.start, e.end);
		};

		return entities.value
			.map((e) => ({ e, ...resolve(e) }))
			.filter(
				(s): s is PlacedSpan =>
					s.start != null && s.end != null && s.end > s.start,
			)
			.sort((a, b) => a.start - b.start);
	});

	// Merge the two independent span sets — syntax-color tokens (base layer) and
	// entity highlights (overlay) — into one ordered run list. Split at every
	// boundary of either set, overlapping entities' included, so each run lies
	// wholly inside or outside every span: it knows its token color and every
	// entity over it.
	const segments = computed<Segment[]>(() => {
		const text = formatted.value.text;
		if (!text) return [];

		// Tokens are in order and don't overlap, so one pointer walks them.
		const toks = [...tokens.value].sort((a, b) => a.start - b.start);
		let tok = 0;
		const kindAt = (i: number): TokenKind | null => {
			while (tok < toks.length && toks[tok]!.end <= i) tok++;
			const token = toks[tok];
			return token && token.start <= i ? token.kind : null;
		};
		const bounds = toks.flatMap((t) => [t.start, t.end]);
		return overlayRuns(text.length, entitySpans.value, bounds).map((run) => ({
			...run,
			text: text.slice(run.start, run.end),
			kind: kindAt(run.start),
		}));
	});

	// Group segments into lines for the numbered gutter. A segment spanning a
	// newline is split at each break so every line holds only its own runs; each
	// part keeps its own char `start` (advanced past preceding parts + newlines)
	// so a selection maps back to the right offset, and the findings of its run.
	const lines = computed<Segment[][]>(() => {
		const out: Segment[][] = [[]];
		for (const seg of segments.value) {
			const parts = seg.text.split("\n");
			let offset = seg.start;
			parts.forEach((part, i) => {
				if (i > 0) out.push([]); // newline → start a new line
				if (part)
					out[out.length - 1]!.push({
						...seg,
						text: part,
						start: offset,
					});
				offset += part.length + 1; // + the split-out "\n"
			});
		}
		return out.map(joinRuns);
	});

	// Inverse of the formatter's raw→formatted char map: for each formatted char
	// index, the raw char index it came from. A formatter whose token lengths
	// change (JSON, where numbers are canonicalized) supplies an exact `inverseMap`
	// — use it directly, so a selection inside a `1e3`→`1000` token snaps to the
	// token's raw start rather than a stray inner char. Otherwise (whitespace-only
	// transforms like XML) invert the forward map: non-whitespace chars pair 1:1 in
	// order, so filling each formatted position with the latest raw index at or
	// before it is exact. Empty map (plain text) means identity.
	const formattedToRaw = computed<number[] | null>(() => {
		const fmt = formatted.value;
		if (fmt.inverseMap) return fmt.inverseMap;
		const map = fmt.map; // raw index → formatted index
		if (map.length === 0) return null; // identity: formatted === raw
		const fmtLen = fmt.text.length;
		const inverse: number[] = new Array(fmtLen + 1);
		let raw = 0;
		for (let f = 0; f <= fmtLen; f++) {
			// Advance raw while its formatted position is still <= f.
			while (raw < map.length - 1 && map[raw + 1]! <= f) raw++;
			inverse[f] = raw;
		}
		return inverse;
	});

	// A formatted-char offset (from a document selection over the shown text) →
	// raw-char index. Identity for plain text; otherwise via the reverse map.
	function charToRaw(formattedOffset: number): number {
		const raw = rawText.value ?? "";
		const inverse = formattedToRaw.value;
		const rawChar = inverse
			? (inverse[Math.max(0, Math.min(formattedOffset, inverse.length - 1))] ??
				0)
			: formattedOffset;
		return Math.max(0, Math.min(rawChar, raw.length));
	}

	// UTF-8 byte offset of a raw-char index (the API's entity locations are byte
	// offsets; JS strings are UTF-16).
	function rawToByte(rawChar: number): number {
		return utf8Length((rawText.value ?? "").slice(0, rawChar));
	}

	// Map a formatted-text selection to a raw *byte* range. Both endpoints resolve
	// through the reverse map, but a formatted token whose raw source is shorter
	// (a canonicalized number: `1e3` shown as `1000`) collapses every interior
	// formatted position onto the token's single raw start — so a selection *inside*
	// such a token would yield an empty raw range and drop a valid add. When the
	// raw range collapses but the formatted selection wasn't empty, expand it to the
	// whole raw token (a number is redacted whole anyway) so the range stays useful.
	function charRangeToBytes(startFmt: number, endFmt: number): ByteRange {
		let rawStart = charToRaw(startFmt);
		let rawEnd = charToRaw(endFmt);
		if (rawEnd <= rawStart && endFmt > startFmt) {
			// Expand to the enclosing raw token: walk out while the raw chars share the
			// same formatted position (the hallmark of a collapsed token like a number).
			// Stop at whitespace — the space before a token collapses onto the same
			// formatted position, but isn't part of the token.
			const map = formatted.value.map;
			const raw = rawText.value ?? "";
			if (map.length) {
				const at = map[rawStart];
				const isWs = (i: number) => /\s/.test(raw[i] ?? "");
				while (rawStart > 0 && map[rawStart - 1] === at && !isWs(rawStart - 1))
					rawStart--;
				while (rawEnd < map.length - 1 && map[rawEnd] === at && !isWs(rawEnd))
					rawEnd++;
			}
		}
		return { start: rawToByte(rawStart), end: rawToByte(rawEnd) };
	}

	return { formatted, lines, parsedCsv, charRangeToBytes };
}
