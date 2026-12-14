import JSZip from "jszip";
import type { MaybeRefOrGetter, ShallowRef } from "vue";
import { loadPdfjs, type PdfGlyph, pageGlyphs } from "#console/utils/preview";

/**
 * A PDF's glyphs, read page by page on demand: a PDF's entity values are read
 * off the glyphs inside their boxes, and only pages with entities need reading.
 */
export interface PdfGlyphSource {
	/** The glyphs of every page read so far, by 1-based page number. */
	pages: Readonly<ShallowRef<ReadonlyMap<number, readonly PdfGlyph[]>>>;
	/**
	 * Read these pages, those not read or asked for yet, in the background. They
	 * publish together once all are read, so values appear at once rather than
	 * page by page.
	 */
	read(pageNumbers: Iterable<number>): void;
}

/** The active document's content, in the shapes its entity values come from. */
export interface StudioContent {
	/** The flat text, for text-backed files (the detection source `"text"`). */
	text: string | null;
	/**
	 * Every DOCX zip entry's bytes (`"docx-parts"`), so a value is sliced from
	 * raw-source byte spans, including parts outside the visible body (e.g.
	 * hyperlink targets in `word/_rels/...`). DOCX has no flat text.
	 */
	docxParts: Map<string, Uint8Array> | null;
	/** The PDF's glyphs, read on demand (`"pdf-glyphs"`). */
	pdfGlyphs: PdfGlyphSource | null;
}

/**
 * Derives the active document's content from its already-loaded preview blob,
 * in the shape its renderer's detection source names; the rest stay null.
 *
 * Each async read guards against a stale response: the file can change while a
 * read is in flight, so a result applies only while its URL is still active.
 */
export function useStudioContent(
	contentUrl: MaybeRefOrGetter<string | null | undefined>,
	detectionSource: MaybeRefOrGetter<string>,
) {
	const text = ref<string | null>(null);
	watch(
		[() => toValue(contentUrl), () => toValue(detectionSource) === "text"],
		async ([url, isText]) => {
			text.value = null;
			if (!url || !isText) return;
			try {
				const read = await (await fetch(url)).text();
				if (toValue(contentUrl) === url) text.value = read;
			} catch {
				if (toValue(contentUrl) === url) text.value = null;
			}
		},
		{ immediate: true },
	);

	const docxParts = shallowRef<Map<string, Uint8Array> | null>(null);
	watch(
		[
			() => toValue(contentUrl),
			() => toValue(detectionSource) === "docx-parts",
		],
		async ([url, isDocx]) => {
			docxParts.value = null;
			if (!url || !isDocx) return;
			try {
				const buffer = await (await fetch(url)).arrayBuffer();
				const zip = await JSZip.loadAsync(buffer);
				const parts = new Map<string, Uint8Array>();
				await Promise.all(
					Object.values(zip.files)
						.filter((f) => !f.dir)
						.map(async (f) => parts.set(f.name, await f.async("uint8array"))),
				);
				if (toValue(contentUrl) === url) docxParts.value = parts;
			} catch {
				if (toValue(contentUrl) === url) docxParts.value = null;
			}
		},
		{ immediate: true },
	);

	// One glyph source per PDF, ended when the file changes or the page goes.
	const pdfGlyphs = shallowRef<(PdfGlyphSource & { end(): void }) | null>(null);
	watch(
		[
			() => toValue(contentUrl),
			() => toValue(detectionSource) === "pdf-glyphs",
		],
		([url, isPdf]) => {
			pdfGlyphs.value?.end();
			pdfGlyphs.value = url && isPdf ? pdfGlyphSource(url) : null;
		},
		{ immediate: true },
	);
	onScopeDispose(() => pdfGlyphs.value?.end());

	const content = computed<StudioContent>(() => ({
		text: text.value,
		docxParts: docxParts.value,
		pdfGlyphs: pdfGlyphs.value,
	}));
	return { content };
}

/**
 * A glyph source over the PDF at `url`. Each batch of pages opens the document
 * in pdf.js, reads the batch's pages in order, and closes it; batches run one
 * after another. Once ended, a batch stops at its next page.
 */
function pdfGlyphSource(url: string): PdfGlyphSource & { end(): void } {
	const pages = shallowRef<ReadonlyMap<number, readonly PdfGlyph[]>>(new Map());
	const asked = new Set<number>();
	let ended = false;
	let queue = Promise.resolve();

	async function readBatch(numbers: number[]) {
		const lib = await loadPdfjs();
		if (ended) return;
		const task = lib.getDocument({ url });
		try {
			const document = await task.promise;
			const read = new Map(pages.value);
			for (const number of numbers) {
				if (ended) return;
				if (number < 1 || number > document.numPages) continue;
				const page = await document.getPage(number);
				read.set(number, await pageGlyphs(page, lib.OPS));
				page.cleanup();
			}
			if (!ended) pages.value = read;
		} finally {
			void task.destroy();
		}
	}

	return {
		pages,
		read(pageNumbers) {
			const batch = [...new Set(pageNumbers)]
				.filter((n) => !asked.has(n))
				.sort((a, b) => a - b);
			if (ended || batch.length === 0) return;
			for (const n of batch) asked.add(n);
			queue = queue
				.then(() => readBatch(batch))
				.catch((error) => console.warn("[studio-pdf] glyphs unread", error));
		},
		end() {
			ended = true;
		},
	};
}
