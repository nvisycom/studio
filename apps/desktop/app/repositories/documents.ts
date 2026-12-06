import { invoke } from "@tauri-apps/api/core";
import type {
	CursorPagination,
	FormatToken,
	ListWorkspaceDocuments,
	UpdateWorkspaceDocument,
	WorkspaceDeletedDocuments,
	WorkspaceDocument,
	WorkspaceDocumentDetails,
	WorkspaceDocumentSummaryPage,
} from "@nvisy/sdk/datatypes";
import type { Repository } from "#console/repositories/types";
import { sha256Hex } from "~/utils/hash";
import { ensureBound, readFile, workspaceHandle } from "./folder";
import { currentRedactions } from "./redaction-records";
import {
	LOCAL_AUTHOR,
	parseBody,
	type StoreRecord,
	storeDelete,
	storeGet,
	storeListAll,
	storeUpsert,
} from "./store";

/*
 * The documents resource of the local store: the files in the workspace's
 * folder. The folder (on disk) holds the bytes; the `documents` store table
 * holds one record per file so each keeps a stable id across renames — the
 * studio tabs, detection runs, and restore all key off that id.
 *
 * `reconcileFolder` brings the two in line before every read: it scans the
 * folder and matches each file to its record by relative path, minting a record
 * for a new file, refreshing a record whose bytes changed (new hash/size), and
 * dropping a record whose file is gone. So a file dropped in via Finder appears,
 * an edited file updates, and a deleted file disappears, without a filesystem
 * watcher. A workspace's scans and writes run one at a time, so two never index
 * the same file twice.
 *
 * Bytes cross from Rust as a raw IPC response (an ArrayBuffer), wrapped here into
 * a `Response` so the studio's `downloadDocument → blob` byte path is identical
 * to the server's. Uploads are written as new files in the folder, each with its
 * own record; the engine writes redaction outputs itself.
 */

/** One file the Rust scan reported: its folder-relative path, size, and hash. */
interface ScannedFile {
	path: string;
	size: number;
	hash: string;
}

/** The scan result: files read, plus paths that exist but couldn't be read. */
interface ScanResult {
	files: ScannedFile[];
	/** Paths present on disk but unreadable this scan — keep their records. */
	skipped: string[];
}

/** A stored document record: the SDK document plus its path within the folder,
 *  and the free-form metadata a caller set on it (absent until one does). */
export type LocalDocument = WorkspaceDocument & {
	path: string;
	metadata?: unknown;
};

/** Split a file name into its base (display) name and lower-case extension. */
function splitName(fileName: string): {
	displayName: string;
	extension: string;
} {
	const dot = fileName.lastIndexOf(".");
	if (dot <= 0) return { displayName: fileName, extension: "" };
	return {
		displayName: fileName,
		extension: fileName.slice(dot + 1).toLowerCase(),
	};
}

/**
 * A path not already in `taken` (lower-cased paths), disambiguating a collision
 * as `name (n).ext`. Compared without case, since the default macOS and Windows
 * file systems treat `Report.pdf` and `report.pdf` as one file.
 */
function uniquePath(name: string, taken: Set<string>): string {
	if (!taken.has(name.toLowerCase())) return name;
	const dot = name.lastIndexOf(".");
	const base = dot > 0 ? name.slice(0, dot) : name;
	const ext = dot > 0 ? name.slice(dot) : "";
	for (let n = 1; ; n++) {
		const candidate = `${base} (${n})${ext}`;
		if (!taken.has(candidate.toLowerCase())) return candidate;
	}
}

/** The record to persist for a document (its path indexes the folder file). */
function toRecord(doc: LocalDocument): StoreRecord {
	return {
		id: doc.id,
		workspaceId: doc.workspaceId,
		name: doc.path,
		kind: doc.kind,
		updatedAt: doc.updatedAt,
		body: JSON.stringify(doc),
	};
}

/** A file's name and raw bytes, ready to write into the folder. */
interface NamedBytes {
	name: string;
	bytes: Uint8Array<ArrayBuffer>;
}

/** Normalize a Blob/File to its name and bytes for writing into the folder. */
async function toNamedBytes(blob: Blob, index: number): Promise<NamedBytes> {
	const name = blob instanceof File ? blob.name : `document-${index + 1}`;
	const bytes = new Uint8Array(await blob.arrayBuffer());
	return { name, bytes };
}

/** Every stored record for a workspace, parsed. */
async function allRecords(workspaceId: string): Promise<LocalDocument[]> {
	return (await storeListAll("documents", workspaceId)).map((record) =>
		parseBody<LocalDocument>(record),
	);
}

/** Each workspace's folder work, chained so it runs one task at a time. */
const folderQueues = new Map<string, Promise<unknown>>();

/**
 * Run `work` once the workspace's earlier folder work has finished, so a scan
 * never interleaves with another scan or a write and two of them never index
 * the same file.
 */
function inFolderQueue<T>(
	workspaceId: string,
	work: () => Promise<T>,
): Promise<T> {
	const run = (folderQueues.get(workspaceId) ?? Promise.resolve()).then(work);
	folderQueues.set(
		workspaceId,
		run.catch(() => undefined),
	);
	return run;
}

/** A reconcile queued but not yet started, per workspace, for callers to share. */
const queuedReconciles = new Map<string, Promise<LocalDocument[]>>();

/**
 * Bring the index in line with the folder and return its records: a new file
 * gets a record, a changed one its new hash and size, a renamed one keeps its id,
 * and a deleted one loses its record. What every read of the folder starts from.
 * Callers that ask while one is still waiting its turn share it.
 */
export function reconcileFolder(workspaceId: string): Promise<LocalDocument[]> {
	const queued = queuedReconciles.get(workspaceId);
	if (queued) return queued;
	const run = inFolderQueue(workspaceId, () => {
		queuedReconciles.delete(workspaceId);
		return reconcile(workspaceId);
	});
	queuedReconciles.set(workspaceId, run);
	return run;
}

/** The reconcile itself; only ever run from the workspace's folder queue. */
async function reconcile(workspaceId: string): Promise<LocalDocument[]> {
	await ensureBound(workspaceId);
	const handle = await workspaceHandle(workspaceId);
	const scan = await invoke<ScanResult>("documents_scan", {
		workspaceId,
	});
	const byPath = new Map(scan.files.map((f) => [f.path, f]));
	// Paths that exist on disk but couldn't be read this scan: keep their
	// records untouched (a transient lock/permission error must not drop a
	// document's stable id by looking like a deletion).
	const skipped = new Set(scan.skipped);
	const records = await allRecords(workspaceId);
	const seen = new Set<string>();
	// Records whose path no longer exists on disk — candidates for a rename
	// match (by content hash) before we treat them as deleted.
	const orphans: LocalDocument[] = [];

	for (const doc of records) {
		const file = byPath.get(doc.path);
		if (!file) {
			// A skipped (unreadable) path still exists — keep the record as-is,
			// don't orphan it.
			if (skipped.has(doc.path)) {
				seen.add(doc.path);
			} else {
				orphans.push(doc);
			}
			continue;
		}
		seen.add(doc.path);
		// The bytes changed on disk: refresh size/hash, keep the id.
		if (file.hash !== doc.hash || file.size !== doc.size) {
			const next: LocalDocument = {
				...doc,
				size: file.size,
				hash: file.hash,
				updatedAt: new Date().toISOString(),
			};
			await storeUpsert("documents", toRecord(next));
		}
	}

	// Match new scanned files to orphaned records by hash first — that's a
	// rename (keep the id, so studio tabs / runs stay bound); only a file
	// with no orphan match is genuinely new and gets a fresh id.
	const orphansByHash = new Map(orphans.map((d) => [d.hash, d]));
	for (const file of scan.files) {
		if (seen.has(file.path)) continue;
		const now = new Date().toISOString();
		const renamed = orphansByHash.get(file.hash);
		if (renamed) {
			orphansByHash.delete(file.hash);
			const { displayName, extension } = splitName(file.path);
			await storeUpsert(
				"documents",
				toRecord({
					...renamed,
					path: file.path,
					displayName,
					extension,
					updatedAt: now,
				}),
			);
			continue;
		}
		const { displayName, extension } = splitName(file.path);
		// A `.redacted.` sibling is a redaction output; everything else is an
		// original.
		const kind: WorkspaceDocument["kind"] = /\.redacted\.[^.]+$/.test(file.path)
			? "redacted"
			: "original";
		const doc: LocalDocument = {
			id: crypto.randomUUID(),
			path: file.path,
			displayName,
			extension,
			originalFilename: file.path,
			size: file.size,
			hash: file.hash,
			kind,
			createdAt: now,
			updatedAt: now,
			uploadedBy: LOCAL_AUTHOR,
			workspaceId,
			workspaceHandle: handle,
		};
		await storeUpsert("documents", toRecord(doc));
	}

	// Any orphan not matched to a rename is genuinely gone — drop its record.
	for (const orphan of orphansByHash.values()) {
		await storeDelete("documents", orphan.id);
	}

	return allRecords(workspaceId);
}

/** Format tokens that name one format, so filtering by `jpg` also matches
 *  `jpeg`, as the server's `formats` filter does. */
const FORMAT_ALIASES: Partial<Record<FormatToken, FormatToken[]>> = {
	jpg: ["jpeg"],
	jpeg: ["jpg"],
	tif: ["tiff"],
	tiff: ["tif"],
	htm: ["html"],
	html: ["htm"],
};

/** The extensions a `formats` filter matches. */
function extensionsOf(formats: FormatToken[]): Set<string> {
	return new Set(formats.flatMap((f) => [f, ...(FORMAT_ALIASES[f] ?? [])]));
}

/** An upload to write into the folder. */
interface NewDocument {
	workspaceId: string;
	workspaceHandle: string;
	path: string;
	bytes: Uint8Array<ArrayBuffer>;
	hash: string;
}

/** Write an upload into the folder and persist its record, returning the doc. */
async function writeDocument(upload: NewDocument): Promise<LocalDocument> {
	// The filename shares the payload, so it goes through JSON and the bytes are
	// a plain number array (same tradeoff as `save_file`). The read path uses a
	// raw response because previews fetch bytes far more often.
	await invoke("documents_write", {
		workspaceId: upload.workspaceId,
		path: upload.path,
		data: Array.from(upload.bytes),
	});
	const now = new Date().toISOString();
	const { displayName, extension } = splitName(upload.path);
	const doc: LocalDocument = {
		id: crypto.randomUUID(),
		path: upload.path,
		displayName,
		extension,
		originalFilename: upload.path,
		size: upload.bytes.byteLength,
		hash: upload.hash,
		kind: "original",
		createdAt: now,
		updatedAt: now,
		uploadedBy: LOCAL_AUTHOR,
		workspaceId: upload.workspaceId,
		workspaceHandle: upload.workspaceHandle,
	};
	await storeUpsert("documents", toRecord(doc));
	return doc;
}

/**
 * A workspace's document by id. A record is addressed by id alone, so one from
 * another workspace is treated as not found: its path would otherwise resolve
 * under THIS workspace's folder and act on the wrong file.
 */
async function findDocument(
	workspaceId: string,
	documentId: string,
): Promise<LocalDocument | null> {
	const record = await storeGet("documents", documentId);
	const doc = record ? parseBody<LocalDocument>(record) : null;
	return doc?.workspaceId === workspaceId ? doc : null;
}

/** A workspace's document by id; throws when there is none. */
async function requireDocument(
	workspaceId: string,
	documentId: string,
): Promise<LocalDocument> {
	const doc = await findDocument(workspaceId, documentId);
	if (!doc) throw new Error(`document ${documentId} not found`);
	return doc;
}

/** The local store's documents resource, backed by the workspace folder. */
export function createDocumentsRepository(): Repository["documents"] {
	return {
		listDocuments: async (
			workspaceId: string,
			query?: ListWorkspaceDocuments & CursorPagination,
		): Promise<WorkspaceDocumentSummaryPage> => {
			// Like the server, list originals unless `kind` says otherwise, newest
			// first, narrowed by the filters a folder can answer. Every match is
			// returned at once, so there is no cursor.
			const current = await reconcileFolder(workspaceId);
			const kinds = query?.kind ?? ["original"];
			const search = query?.search?.trim().toLowerCase();
			const extensions = query?.formats?.length
				? extensionsOf(query.formats)
				: null;
			const items = current
				.filter(
					(d) =>
						kinds.includes(d.kind) &&
						(!extensions || extensions.has(d.extension)) &&
						(!query?.hash || d.hash === query.hash) &&
						(!search || d.displayName.toLowerCase().includes(search)),
				)
				.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
			// An original has a redaction while one's output is still on disk.
			const redacted = new Set(
				(await currentRedactions(workspaceId, current)).map(
					({ redaction }) => redaction.documentId,
				),
			);
			return {
				items: items.map((d) => ({
					...d,
					hasRedaction: d.kind === "original" && redacted.has(d.id),
				})),
			};
		},

		getDocument: async (
			workspaceId: string,
			documentId: string,
		): Promise<WorkspaceDocumentDetails> => {
			const doc = await requireDocument(workspaceId, documentId);
			return { ...doc, metadata: doc.metadata ?? null };
		},

		downloadDocument: async (
			workspaceId: string,
			documentId: string,
		): Promise<Response> => {
			await ensureBound(workspaceId);
			const doc = await requireDocument(workspaceId, documentId);
			return new Response(await readFile(workspaceId, doc.path));
		},

		uploadDocuments: (
			workspaceId: string,
			documents: Blob | Blob[],
		): Promise<WorkspaceDocument[]> =>
			inFolderQueue(workspaceId, async () => {
				// The folder as it is on disk, so an upload neither takes the name of
				// a file not yet indexed nor re-adds content already there.
				const existing = await reconcile(workspaceId);
				const handle = await workspaceHandle(workspaceId);
				const byHash = new Map(existing.map((d) => [d.hash, d]));
				const usedPaths = new Set(existing.map((d) => d.path.toLowerCase()));
				const blobs = Array.isArray(documents) ? documents : [documents];
				const out: WorkspaceDocument[] = [];
				for (const [index, blob] of blobs.entries()) {
					const { name, bytes } = await toNamedBytes(blob, index);
					const hash = await sha256Hex(bytes);
					const same = byHash.get(hash);
					if (same) {
						out.push(same);
						continue;
					}
					// A name already taken gets a unique "name (n).ext".
					const path = uniquePath(name, usedPaths);
					usedPaths.add(path.toLowerCase());
					const doc = await writeDocument({
						workspaceId,
						workspaceHandle: handle,
						path,
						bytes,
						hash,
					});
					byHash.set(hash, doc);
					out.push(doc);
				}
				return out;
			}),

		updateDocument: (
			workspaceId: string,
			documentId: string,
			updates: UpdateWorkspaceDocument,
		): Promise<WorkspaceDocumentDetails> =>
			inFolderQueue(workspaceId, async () => {
				const current = await requireDocument(workspaceId, documentId);
				const next: LocalDocument = {
					...current,
					displayName: updates.displayName ?? current.displayName,
					...(updates.metadata !== undefined
						? { metadata: updates.metadata }
						: {}),
					updatedAt: new Date().toISOString(),
				};
				await storeUpsert("documents", toRecord(next));
				return { ...next, metadata: next.metadata ?? null };
			}),

		deleteDocument: (workspaceId: string, documentId: string): Promise<void> =>
			inFolderQueue(workspaceId, async () => {
				await ensureBound(workspaceId);
				const doc = await requireDocument(workspaceId, documentId);
				await invoke("documents_remove", { workspaceId, path: doc.path });
				await storeDelete("documents", documentId);
			}),

		deleteDocuments: (
			workspaceId: string,
			documentIds: string[],
		): Promise<WorkspaceDeletedDocuments> =>
			inFolderQueue(workspaceId, async () => {
				await ensureBound(workspaceId);
				const deleted: string[] = [];
				const skipped: string[] = [];
				for (const id of documentIds) {
					const doc = await findDocument(workspaceId, id);
					if (!doc) {
						skipped.push(id);
						continue;
					}
					await invoke("documents_remove", { workspaceId, path: doc.path });
					await storeDelete("documents", id);
					deleted.push(id);
				}
				return { deleted, skipped };
			}),
	};
}
