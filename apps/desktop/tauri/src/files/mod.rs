//! Native file I/O behind the web layer's file bridge.
//!
//! The shared UI ingests documents and saves redacted output through a host
//! seam (`useFileBridge`). On the web that seam is unset and the browser's own
//! `<input>` / anchor-download handle it; on desktop the commands here fill it
//! with the real Finder open/save panels (`dialog`), OS drag-drop (`drop`), and
//! a watched auto-upload folder (`watch`). Everything touching the filesystem
//! runs in the Rust process, so the webview never needs filesystem scope.

mod dialog;
mod drop;
pub mod watch;

use std::io::Read;
use std::path::Path;

use tauri::{AppHandle, Runtime};

pub use self::dialog::pick_folder;
use self::dialog::{FileFilter, PickedFile};
pub use self::drop::{DropLimit, on_window_event};
use self::watch::WatchConfig;
use crate::error::{Error, Result};

/// Open a native file picker and return the chosen files' names and bytes. The
/// frontend's file bridge wraps them back into `File`s for the upload pipeline.
/// An empty result means the user cancelled.
#[tauri::command]
pub async fn open_files<R: Runtime>(
    app: AppHandle<R>,
    filters: Vec<FileFilter>,
) -> Result<Vec<PickedFile>> {
    dialog::pick_open_files(&app, filters).await
}

/// Save bytes to a path chosen via a native save panel, seeded with
/// `suggested_name`. Returns `false` if the user cancelled.
#[tauri::command]
pub async fn save_file<R: Runtime>(
    app: AppHandle<R>,
    suggested_name: String,
    data: Vec<u8>,
) -> Result<bool> {
    dialog::write_save_file(&app, &suggested_name, data).await
}

/// Publish the workspace's effective upload cap so the Rust drop handler can
/// skip an oversized file by its metadata before reading it. `None` = no cap.
#[tauri::command]
pub fn set_drop_limit<R: Runtime>(app: AppHandle<R>, max_bytes: Option<u64>) {
    drop::store_limit(&app, max_bytes);
}

/// Prompt for a folder to watch, auto-uploading its files to `workspace_id`
/// (accepting only the given extensions, lower-case, no dot). Emits the existing
/// backlog and then new arrivals as `folder-file` events; persists the config.
/// Returns the chosen config, or null if the user cancelled the picker.
#[tauri::command]
pub async fn set_watch_folder<R: Runtime>(
    app: AppHandle<R>,
    workspace_id: String,
    extensions: Vec<String>,
) -> Result<Option<WatchConfig>> {
    let Some(folder) = dialog::pick_folder(&app).await? else {
        return Ok(None);
    };
    let config = WatchConfig {
        folder: folder.to_string_lossy().into_owned(),
        workspace_id,
    };
    let accepted = extensions.into_iter().collect();
    watch::set_folder(&app, &config, &accepted)?;
    // A fresh pick: emit the backlog now, since the frontend is listening.
    let backlog = config.clone();
    crate::blocking(move || {
        watch::emit_backlog(&app, &backlog, &accepted);
        Ok(())
    })
    .await?;
    Ok(Some(config))
}

/// Arm the watcher for the persisted folder with the accepted-extension
/// allowlist (`extensions`, lower-case, no dot) and emit the files already in
/// it. The frontend calls this once at startup, since the allowlist is its own;
/// disallowed files are skipped before they are read.
#[tauri::command]
pub async fn scan_watch_folder<R: Runtime>(
    app: AppHandle<R>,
    extensions: Vec<String>,
) -> Result<()> {
    crate::blocking(move || {
        watch::scan(&app, extensions);
        Ok(())
    })
    .await
}

/// The current watched-folder config, or null if none is set.
#[tauri::command]
pub fn watch_folder<R: Runtime>(app: AppHandle<R>) -> Option<WatchConfig> {
    watch::config(&app)
}

/// Stop watching and clear the persisted watched-folder config.
#[tauri::command]
pub fn clear_watch_folder<R: Runtime>(app: AppHandle<R>) {
    watch::clear(&app);
}

/// Reads a whole file, refusing one larger than `limit` bytes (`None` for no
/// limit).
///
/// The file is opened once and both checks go through that handle: its reported
/// size first, so an oversized file is refused without loading it, then the read
/// itself is bounded, since a file in a shared folder can grow in between.
pub(crate) fn read_bounded(path: &Path, limit: Option<u64>) -> Result<Vec<u8>> {
    let file = std::fs::File::open(path)?;
    let too_large = |size, limit| Error::TooLarge {
        path: path.to_owned(),
        size,
        limit,
    };

    let size = file.metadata()?.len();
    if let Some(limit) = limit
        && size > limit
    {
        return Err(too_large(size, limit));
    }

    let mut bytes = Vec::with_capacity(usize::try_from(size).unwrap_or_default());
    file.take(limit.map_or(u64::MAX, |limit| limit.saturating_add(1)))
        .read_to_end(&mut bytes)?;
    let read = u64::try_from(bytes.len()).unwrap_or(u64::MAX);
    if let Some(limit) = limit
        && read > limit
    {
        return Err(too_large(read, limit));
    }
    Ok(bytes)
}
