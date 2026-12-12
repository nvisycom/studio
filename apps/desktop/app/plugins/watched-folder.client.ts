import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { until } from "@vueuse/core";
import { NvisyApiError } from "@nvisy/sdk";
import type { Nvisy } from "@nvisy/sdk";
import type { WatchedFolder } from "#console/composables/documents/useWatchedFolder";
import { createDocumentsRepository } from "~/repositories/documents";
import { storeGet } from "~/repositories/store";
import { sha256Hex } from "~/utils/hash";

/**
 * Auto-upload files from the watched folder.
 *
 * The Rust watcher (see `watch.rs`) reads each new or backlog file and emits it
 * as a `folder-file` event carrying its bytes and the workspace it's bound to.
 * Here it is uploaded to that workspace: a local workspace's go into its folder
 * through the local documents repository, which skips content the folder
 * already holds; a server workspace's go through the SDK client, once signed
 * in. Runs even with the window hidden to the tray.
 *
 * The backlog can be hundreds of files and is emitted again on every launch, so
 * uploading each as it arrives would flood the server. Three things keep it
 * gentle:
 *   - content dedup against the server: each file is hashed (SHA-256) and the
 *     workspace is asked whether it already holds that content
 *     (`listDocuments({ hash })`) before any bytes are sent. The server is the
 *     single source of truth, so this survives restarts and works across
 *     devices with no local bookkeeping;
 *   - batching: new files upload `UPLOAD_BATCH` at a time in one call (with a
 *     short `BATCH_GAP` pause between batches), turning a 200-file backlog into
 *     a couple dozen paced requests;
 *   - backoff: a batch that fails with a retryable error (5xx/408/429, the
 *     server is busy) waits and retries; a batch that fails for a client reason
 *     (4xx) is dropped, since retrying won't help.
 *
 * A batch that still can't be delivered (the server stayed busy or couldn't be
 * reached, the local folder refused the write) is put back for a later pass, up
 * to `MAX_REQUEUES` times per file, so a lasting failure doesn't retry forever.
 */
interface FolderFile {
	name: string;
	data: number[];
	workspaceId: string;
}

/** A file ready to upload, paired with its source event so a failed upload can
 * requeue exactly the files that still need sending. */
interface PreparedUpload {
	file: File;
	source: FolderFile;
}

/** Files sent to the server per upload call. */
const UPLOAD_BATCH = 8;
/** Pause between successful batches, so we never saturate the connection pool. */
const BATCH_GAP = 300;
/** Attempts for a batch that keeps hitting retryable (server-busy) errors. */
const MAX_ATTEMPTS = 5;
/** Times a file is put back for a later pass after its batch failed. */
const MAX_REQUEUES = 5;
/** First backoff delay; doubles each retry, capped at `MAX_BACKOFF`. */
const BASE_BACKOFF = 500;
const MAX_BACKOFF = 8000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A retryable error means the server is busy (5xx/408/429), not that the file
 * is bad — worth waiting out. Anything else (or a non-API error) is not. */
const isRetryable = (error: unknown) =>
	error instanceof NvisyApiError && error.isRetryable();

export default defineNuxtPlugin((nuxtApp) => {
	// The main window alone owns the watched folder: the spotlight window renders
	// the same app, and a second listener would upload every file twice.
	if (!isTauri() || getCurrentWindow().label !== "main") return;

	const client = nuxtApp.$nvisyClient;
	const localDocuments = createDocumentsRepository();

	/** Whether the workspace is a local one, which the on-device store holds. */
	async function isLocal(workspaceId: string): Promise<boolean> {
		return (await storeGet("workspaces", workspaceId)) !== null;
	}

	// Pending files, drained in batches. Enqueue never blocks the event handler;
	// a single `draining` pass owns the uploads so batches never overlap.
	const queue: FolderFile[] = [];
	let draining = false;

	/** Delay before retrying a batch that couldn't be delivered. */
	const REQUEUE_DELAY = 5_000;
	/** How many times each file has been put back after its batch failed. */
	const requeues = new WeakMap<FolderFile, number>();

	/** Put files back for a later pass, dropping any already put back
	 * `MAX_REQUEUES` times, then wait before the next batch. */
	async function requeue(items: FolderFile[]) {
		for (const item of items) {
			const count = (requeues.get(item) ?? 0) + 1;
			if (count > MAX_REQUEUES) {
				console.error("[watch] giving up on", item.name);
				continue;
			}
			requeues.set(item, count);
			queue.push(item);
		}
		await sleep(REQUEUE_DELAY);
	}

	/** Drop files whose content the workspace already holds (no bytes sent), and
	 * return the rest as ready-to-upload `File`s (paired with the source event, so
	 * a failed upload can requeue exactly the files that still need sending). */
	async function newFiles(
		sdk: Nvisy,
		items: FolderFile[],
		workspaceId: string,
	): Promise<PreparedUpload[]> {
		const out: PreparedUpload[] = [];
		for (const item of items) {
			const bytes = new Uint8Array(item.data);
			const hash = await sha256Hex(bytes);
			const existing = await sdk.documents.listDocuments(workspaceId, {
				hash,
				limit: 1,
			});
			if (existing.items.length === 0) {
				out.push({ file: new File([bytes], item.name), source: item });
			}
		}
		return out;
	}

	/** Upload one batch, retrying with backoff while the server is busy. Returns
	 * `"ok"` on success, `"retry"` when the server stayed busy through every
	 * attempt (the caller should requeue), or `"drop"` for a client error (4xx)
	 * that retrying can't fix. */
	async function uploadBatch(
		sdk: Nvisy,
		files: File[],
		workspaceId: string,
	): Promise<"ok" | "retry" | "drop"> {
		let backoff = BASE_BACKOFF;
		for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
			try {
				await sdk.documents.uploadDocuments(workspaceId, files);
				return "ok";
			} catch (error) {
				if (!isRetryable(error)) {
					console.error("[watch] dropping batch (client error)", error);
					return "drop";
				}
				if (attempt < MAX_ATTEMPTS) {
					await sleep(backoff);
					backoff = Math.min(backoff * 2, MAX_BACKOFF);
				}
			}
		}
		// Server stayed busy through every attempt — worth trying again later.
		return "retry";
	}

	async function drain() {
		if (draining) return;
		draining = true;
		let first = true;
		while (queue.length > 0) {
			// Take a run of files for a single workspace: the folder is bound to one
			// workspace, but a rebind can leave events for the previous one still
			// queued, so never mix workspaces in one upload call.
			const workspaceId = queue[0]?.workspaceId;
			if (!workspaceId) {
				queue.shift();
				continue;
			}
			const local = await isLocal(workspaceId).catch(() => false);
			const sdk = client.value;
			// A server workspace's files wait for sign-in, which drains again.
			if (!local && !sdk) break;
			const batch: FolderFile[] = [];
			while (
				batch.length < UPLOAD_BATCH &&
				queue[0]?.workspaceId === workspaceId
			) {
				const item = queue.shift();
				if (item) batch.push(item);
			}
			if (local || !sdk) {
				try {
					await localDocuments.uploadDocuments(
						workspaceId,
						batch.map(
							(item) => new File([new Uint8Array(item.data)], item.name),
						),
					);
				} catch (error) {
					// Retrying the whole batch is safe: content the folder already holds
					// is returned as is, not written again.
					console.error("[watch] failed to add files to the folder", error);
					await requeue(batch);
				}
				continue;
			}
			try {
				const prepared = await newFiles(sdk, batch, workspaceId);
				if (prepared.length > 0) {
					if (!first) await sleep(BATCH_GAP);
					first = false;
					const result = await uploadBatch(
						sdk,
						prepared.map((p) => p.file),
						workspaceId,
					);
					// The server stayed busy: put back the files it doesn't hold yet.
					if (result === "retry") await requeue(prepared.map((p) => p.source));
				}
			} catch (error) {
				// The existence check failed (the server unreachable): try again later.
				console.error("[watch] failed to prepare batch", error);
				await requeue(batch);
			}
		}
		draining = false;
	}

	// Rust keeps the watched folder disarmed until the frontend supplies its
	// accepted-extension allowlist (the frontend is the single source of truth;
	// Rust never persists it), so arm it once at startup, which also emits the
	// backlog; only once the listener is in place, so the backlog isn't missed.
	// A server workspace's backlog can't upload before sign-in, so its folder is
	// armed only then rather than read into the queue to wait.
	async function arm() {
		const watched = await invoke<WatchedFolder | null>("watch_folder");
		const local = watched
			? await isLocal(watched.workspaceId).catch(() => false)
			: true;
		if (!local) await until(client).toBeTruthy();
		await invoke("scan_watch_folder", { extensions: [...ACCEPTED_EXTENSIONS] });
	}
	listen<FolderFile>("folder-file", (event) => {
		if (!isAcceptedFileName(event.payload.name)) return; // unsupported type
		queue.push(event.payload);
		void drain();
	})
		.then(arm)
		.catch((error) =>
			console.error("[watch] failed to watch the folder", error),
		);
	// Files for a server workspace wait for sign-in, so drain once the client is
	// ready.
	until(client)
		.toBeTruthy()
		.then(() => void drain());

	// Fill the shared watched-folder seam so the settings card can configure it
	// without importing Tauri. `set` opens the native folder picker (Rust-side)
	// and hands the watcher the shared accepted-extension allowlist.
	setWatchedFolder({
		get: () => invoke<WatchedFolder | null>("watch_folder"),
		set: (workspaceId) =>
			invoke<WatchedFolder | null>("set_watch_folder", {
				workspaceId,
				extensions: [...ACCEPTED_EXTENSIONS],
			}),
		clear: () => invoke("clear_watch_folder").then(() => undefined),
	});
});
