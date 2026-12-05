//! Watched folder: auto-upload files that appear in a chosen directory.
//!
//! The user points the app at an inbox folder bound to a workspace. This module
//! watches it (the existing backlog on start, then new arrivals), reads each
//! supported file in Rust, and emits it to the frontend as [`FOLDER_FILE_EVENT`]
//! — the frontend uploads it to the bound workspace through the SDK client (the
//! Rust side has no auth/workspace context). Only the folder path and workspace
//! binding cross into Rust; the upload itself stays in the web layer.
//!
//! Like the drag-drop path, reading happens in Rust so the webview needs no
//! filesystem scope.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use notify::{EventKind, RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{DebounceEventResult, Debouncer, RecommendedCache, new_debouncer};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use super::dialog::read_file;
use crate::error::{Error, Result};
use crate::store;

/// The persisted watched-folder configuration: the folder to watch and the
/// workspace its files auto-upload to.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchConfig {
    pub folder: String,
    pub workspace_id: String,
}

/// Key holding the watched-folder config (`{ folder, workspaceId }`) or absent.
const WATCH_KEY: &str = "watch_folder";

/// The watched-folder config, or `None` when no folder is watched (or the store
/// can't be read).
///
/// A stored value that doesn't parse as a [`WatchConfig`] is deleted, so it is
/// forgotten once rather than skipped on every boot; the user re-picks the
/// folder.
fn stored_config<R: Runtime>(app: &AppHandle<R>) -> Option<WatchConfig> {
    let store = store::open(app)?;
    let value = store.get(WATCH_KEY)?;
    serde_json::from_value(value)
        .inspect_err(|_| {
            store.delete(WATCH_KEY);
        })
        .ok()
}

/// Persist (or clear) the watched-folder config.
fn store_config<R: Runtime>(app: &AppHandle<R>, config: Option<&WatchConfig>) {
    let Some(store) = store::open(app) else {
        return;
    };
    let Some(config) = config else {
        store.delete(WATCH_KEY);
        return;
    };
    match serde_json::to_value(config) {
        Ok(value) => store.set(WATCH_KEY, value),
        Err(error) => log::warn!("failed to persist the watched folder: {error}"),
    }
}

/// Event carrying one file found in the watched folder to the frontend.
pub const FOLDER_FILE_EVENT: &str = "folder-file";

/// How long to coalesce filesystem events, so a single file write (which fires
/// several create/modify events) is handled once, after it settles.
const DEBOUNCE: Duration = Duration::from_millis(750);

/// The active watcher, held in app state so setting a new folder replaces the
/// previous one. Dropping a watcher stops it.
#[derive(Default)]
pub struct WatchState(Mutex<Option<Debouncer<RecommendedWatcher, RecommendedCache>>>);

/// A file surfaced from the watched folder, sent to the frontend to upload.
#[derive(Clone, Serialize)]
struct FolderFile {
    /// The file's base name.
    name: String,
    /// The file's contents.
    data: Vec<u8>,
    /// The workspace the frontend should upload it to (the folder's binding).
    workspace_id: String,
}

/// Start (or restart) watching `config.folder`, binding auto-uploads to
/// `config.workspace_id` and accepting only files whose extension is in
/// `accepted` (lower-case, no dot; empty accepts all). Persists the config and
/// watches for new arrivals; the existing backlog is the caller's to emit, via
/// [`emit_backlog`], once the frontend is ready to receive it.
///
/// # Errors
///
/// When the folder isn't a folder or can't be watched.
pub fn set_folder<R: Runtime>(
    app: &AppHandle<R>,
    config: &WatchConfig,
    accepted: &HashSet<String>,
) -> Result<()> {
    let path = PathBuf::from(&config.folder);
    if !path.is_dir() {
        return Err(Error::NotAFolder(path));
    }

    // Watcher callback: on any create/modify, read the newly-present supported
    // files under the changed paths and emit them.
    let handle = app.clone();
    let workspace_id = config.workspace_id.clone();
    let exts = accepted.clone();
    let mut debouncer = new_debouncer(DEBOUNCE, None, move |result: DebounceEventResult| {
        let events = match result {
            Ok(events) => events,
            Err(errors) => {
                for error in errors {
                    log::warn!("watch error: {error}");
                }
                return;
            }
        };
        for event in events {
            if !matches!(event.kind, EventKind::Create(_) | EventKind::Modify(_)) {
                continue;
            }
            for path in &event.paths {
                emit_file(&handle, path, &workspace_id, &exts);
            }
        }
    })?;
    debouncer.watch(&path, RecursiveMode::Recursive)?;

    // Replace any previous watcher (dropping it stops it) and persist the config.
    *state(app)
        .0
        .lock()
        .map_err(|_| Error::Poisoned("watch state"))? = Some(debouncer);
    store_config(app, Some(config));
    Ok(())
}

/// Stop watching and clear the persisted config.
pub fn clear<R: Runtime>(app: &AppHandle<R>) {
    if let Ok(mut guard) = state(app).0.lock() {
        *guard = None; // dropping the debouncer stops the watch
    }
    store_config(app, None);
}

/// The persisted watched-folder config, if any.
pub fn config<R: Runtime>(app: &AppHandle<R>) -> Option<WatchConfig> {
    stored_config(app)
}

/// Re-emit the current backlog of the watched folder, and re-arm the live
/// watcher to filter by `extensions` too. The frontend calls this once it's
/// authenticated (the restore below only re-arms the watcher — it can't upload
/// the backlog itself, since the client isn't ready at boot). The frontend
/// supplies the accepted-extension allowlist (its own source of truth) so a
/// disallowed file is skipped before it's ever read; nothing is persisted here.
pub fn scan<R: Runtime>(app: &AppHandle<R>, extensions: Vec<String>) {
    let Some(config) = stored_config(app) else {
        return;
    };
    let accepted = extensions.into_iter().collect();
    // Re-arm the watcher with the allowlist so future arrivals filter too (the
    // boot-time `restore` armed it with none, since the frontend wasn't ready).
    if let Err(error) = set_folder(app, &config, &accepted) {
        log::warn!("failed to re-arm watched folder on scan: {error}");
    }
    emit_backlog(app, &config, &accepted);
}

/// On startup, the watched folder is left *disarmed*: the persisted config is
/// kept, but no watcher runs until the frontend's `scan` arms it with the
/// accepted-extension allowlist (which the frontend owns and isn't available at
/// boot). This deliberately does nothing beyond confirming a config exists —
/// arming with an empty (accept-all) allowlist would let the watcher read and
/// emit a disallowed file before `scan`, which we want to avoid. The frontend
/// calls `scan` as soon as its client is ready, which both arms the watcher and
/// emits the existing backlog.
pub fn restore<R: Runtime>(app: &AppHandle<R>) {
    // Intentionally does not arm a watcher — see the doc comment. Just note
    // whether a folder is configured (the frontend's `scan` does the arming).
    if stored_config(app).is_some() {
        log::debug!("watched folder configured; awaiting frontend scan to arm it");
    }
}

/// Read and emit one file if it's a supported, readable, in-limit regular file.
fn emit_file<R: Runtime>(
    app: &AppHandle<R>,
    path: &Path,
    workspace_id: &str,
    accepted: &HashSet<String>,
) {
    if !path.is_file() || !is_accepted(path, accepted) {
        return;
    }
    // Apply the same effective upload cap as native drops, so an oversized file
    // is never read into memory or emitted just for the server to reject it.
    let max_bytes = app.state::<super::drop::DropLimit>().get();
    match read_file(path, max_bytes) {
        Ok(picked) => {
            let file = FolderFile {
                name: picked.name,
                data: picked.data,
                workspace_id: workspace_id.to_owned(),
            };
            if let Err(error) = app.emit(FOLDER_FILE_EVENT, file) {
                log::warn!("failed to emit watched file: {error}");
            }
        }
        Err(error) => log::warn!("skipping watched file {}: {error}", path.display()),
    }
}

/// Emit every supported file already under the folder, descending into
/// subfolders (matching the recursive watch). Traversal is iterative (an
/// explicit stack, not recursion) so a deep tree can't overflow the call stack,
/// and symlinked directories are skipped so a symlink cycle can't loop forever.
pub fn emit_backlog<R: Runtime>(
    app: &AppHandle<R>,
    config: &WatchConfig,
    accepted: &HashSet<String>,
) {
    let workspace_id = config.workspace_id.as_str();
    let mut dirs = vec![PathBuf::from(&config.folder)];
    while let Some(dir) = dirs.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            // `file_type` doesn't follow symlinks, so a symlinked directory
            // reports as a symlink (not a dir) and is neither descended into nor
            // uploaded — no cycles.
            match entry.file_type() {
                Ok(ft) if ft.is_dir() => dirs.push(path),
                Ok(ft) if ft.is_file() => emit_file(app, &path, workspace_id, accepted),
                _ => {}
            }
        }
    }
}

/// Whether a path's extension is accepted. An empty allowlist accepts every
/// extension (used on restore; the frontend's own allowlist then filters).
fn is_accepted(path: &Path, accepted: &HashSet<String>) -> bool {
    if accepted.is_empty() {
        return true;
    }
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| accepted.contains(&ext.to_ascii_lowercase()))
}

fn state<R: Runtime>(app: &AppHandle<R>) -> tauri::State<'_, WatchState> {
    app.state::<WatchState>()
}
