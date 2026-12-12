//! Watched folder: auto-upload files that appear in a chosen directory.
//!
//! The user points the app at an inbox folder bound to a workspace. This module
//! watches it (the existing backlog on start, then new arrivals), reads each
//! supported file in Rust, and emits it to the frontend as [`FOLDER_FILE_EVENT`]
//! — the frontend uploads it to the bound workspace through that workspace's
//! repository. Only the folder path and workspace binding cross into Rust; the
//! upload itself stays in the web layer.
//!
//! At startup the persisted config is kept but no watcher runs: the frontend
//! owns the accepted-extension allowlist, so its [`scan`] arms the watcher and
//! emits the backlog. Arming earlier with no allowlist would read and emit files
//! the frontend refuses.
//!
//! Like the drag-drop path, reading happens in Rust so the webview needs no
//! filesystem scope.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use notify::{EventKind, RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{DebounceEventResult, Debouncer, RecommendedCache, new_debouncer};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use super::dialog::read_file;
use crate::documents::WorkspaceFolders;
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
pub fn config<R: Runtime>(app: &AppHandle<R>) -> Option<WatchConfig> {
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
pub struct WatchState(Mutex<Option<Watcher>>);

/// A file surfaced from the watched folder, sent to the frontend to upload.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct FolderFile {
    /// The file's base name.
    name: String,
    /// The file's contents.
    data: Vec<u8>,
    /// The workspace the frontend should upload it to (the folder's binding).
    workspace_id: String,
}

/// The running watcher, if any.
type Watcher = Debouncer<RecommendedWatcher, RecommendedCache>;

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
    let mut active = lock(app);
    // Replace any previous watcher (dropping it stops it) and persist the config.
    *active = Some(watcher(app, config, accepted)?);
    store_config(app, Some(config));
    Ok(())
}

/// Stop watching and clear the persisted config.
pub fn clear<R: Runtime>(app: &AppHandle<R>) {
    let mut active = lock(app);
    *active = None; // dropping the debouncer stops the watch
    store_config(app, None);
}

/// Arm the watcher for the persisted folder with the accepted-extension
/// allowlist (`extensions`, the frontend's own source of truth, never persisted
/// here), then emit the folder's current backlog. Disallowed files are skipped
/// before they are read.
pub fn scan<R: Runtime>(app: &AppHandle<R>, extensions: Vec<String>) {
    let accepted = extensions.into_iter().collect();
    let armed = {
        // The config is read under the lock a pick or a clear holds while it
        // changes the config, so the watcher armed here is for the folder
        // stored now, never one a newer pick has replaced.
        let mut active = lock(app);
        let Some(config) = config(app) else {
            return;
        };
        match watcher(app, &config, &accepted) {
            Ok(watcher) => *active = Some(watcher),
            Err(error) => log::warn!("failed to arm the watched folder on scan: {error}"),
        }
        config
    };
    emit_backlog(app, &armed, &accepted);
}

/// A watcher for `config.folder` that reads each new or changed file it accepts
/// and emits it for `config.workspace_id`.
fn watcher<R: Runtime>(
    app: &AppHandle<R>,
    config: &WatchConfig,
    accepted: &HashSet<String>,
) -> Result<Watcher> {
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
    Ok(debouncer)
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
    // A file the workspace's own folder scan indexes is already one of its
    // documents (redaction outputs included), so uploading it would only copy it
    // into itself.
    if app.state::<WorkspaceFolders>().indexes(workspace_id, path) {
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
/// extension.
fn is_accepted(path: &Path, accepted: &HashSet<String>) -> bool {
    if accepted.is_empty() {
        return true;
    }
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| accepted.contains(&ext.to_ascii_lowercase()))
}

/// The active watcher, locked. A pick, a scan and a clear each hold it from
/// reading or writing the config until the watcher matches it. A panic while it
/// was held leaves nothing half-changed (the slot is replaced whole), so a
/// poisoned lock is taken as is.
fn lock<R: Runtime>(app: &AppHandle<R>) -> MutexGuard<'_, Option<Watcher>> {
    app.state::<WatchState>()
        .inner()
        .0
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
}
