import type * as PdfjsLib from "pdfjs-dist";

declare global {
	/** pdf.js's viewer module reads the library from here when it loads. */
	var pdfjsLib: typeof PdfjsLib | undefined;
}

let loading: Promise<typeof PdfjsLib> | null = null;

/**
 * Load pdf.js once per app: the PDF preview draws with it and the studio reads
 * entity values from it. The worker is emitted as an asset on our own origin
 * (`?url`), so it works offline on desktop and under the CSP. The library is
 * also set on `globalThis.pdfjsLib`, where pdf.js's viewer module takes it from
 * when it loads. A failed load is forgotten, so the next use retries.
 */
export function loadPdfjs(): Promise<typeof PdfjsLib> {
	loading ??= (async () => {
		const [lib, { default: workerSrc }] = await Promise.all([
			import("pdfjs-dist"),
			import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
		]);
		lib.GlobalWorkerOptions.workerSrc = workerSrc;
		globalThis.pdfjsLib = lib;
		return lib;
	})().catch((error) => {
		loading = null;
		throw error;
	});
	return loading;
}
