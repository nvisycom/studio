//! Native open/save/folder panels and the filesystem reads behind them.
//!
//! Open and save go through the OS dialog; the user's pick is the only grant, so
//! the webview never needs filesystem scope. The read helpers here are shared
//! with the drag-drop and watched-folder paths, which read the same way.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};
use tauri_plugin_dialog::{DialogExt, FilePath};
use tokio::sync::oneshot;

use super::read_bounded;
use crate::error::Result;

/// A file the user picked, delivered to the webview as its name plus raw bytes
/// (which the frontend wraps back into a `File` for the upload pipeline).
#[derive(Clone, Serialize)]
pub struct PickedFile {
    /// The file's base name, e.g. `contract.docx`.
    pub name: String,
    /// The file's contents.
    pub data: Vec<u8>,
}

/// An extension filter for the open panel, e.g. `{ name: "Documents",
/// extensions: ["docx", "pdf"] }`. Built by the frontend from the shared
/// accepted-extensions list so both hosts enforce the same allowlist.
#[derive(Deserialize)]
pub struct FileFilter {
    pub name: String,
    pub extensions: Vec<String>,
}

/// Show a native open panel and read every chosen file. Returns an empty vec if
/// the user cancels. Errors surface a read failure (e.g. a file vanished between
/// pick and read) to the caller.
pub async fn pick_open_files<R: Runtime>(
    app: &AppHandle<R>,
    filters: Vec<FileFilter>,
) -> Result<Vec<PickedFile>> {
    let mut builder = app.dialog().file();
    for filter in &filters {
        let exts: Vec<&str> = filter.extensions.iter().map(String::as_str).collect();
        builder = builder.add_filter(&filter.name, &exts);
    }

    let Some(picked) = pick_files(builder).await else {
        return Ok(Vec::new());
    };
    let paths = picked
        .into_iter()
        .map(into_path)
        .collect::<Result<Vec<_>>>()?;
    // The open picker applies no explicit cap (the upload pipeline enforces the
    // workspace/server limits); read unbounded.
    crate::blocking(move || paths.iter().map(|path| read_file(path, None)).collect()).await
}

/// Show a native save panel seeded with `suggested_name` and write `data` to the
/// chosen path. Returns `false` if the user cancels.
pub async fn write_save_file<R: Runtime>(
    app: &AppHandle<R>,
    suggested_name: &str,
    data: Vec<u8>,
) -> Result<bool> {
    let Some(path) = pick_save_path(app.dialog().file().set_file_name(suggested_name)).await else {
        return Ok(false);
    };
    let path = into_path(path)?;
    crate::blocking(move || Ok(std::fs::write(path, data)?)).await?;
    Ok(true)
}

/// Bridge the dialog's callback-style `pick_files` to an awaitable result.
async fn pick_files<R: Runtime>(
    builder: tauri_plugin_dialog::FileDialogBuilder<R>,
) -> Option<Vec<FilePath>> {
    let (tx, rx) = oneshot::channel();
    builder.pick_files(move |paths| {
        let _ = tx.send(paths);
    });
    rx.await.ok().flatten()
}

/// Bridge the dialog's callback-style `save_file` to an awaitable result.
async fn pick_save_path<R: Runtime>(
    builder: tauri_plugin_dialog::FileDialogBuilder<R>,
) -> Option<FilePath> {
    let (tx, rx) = oneshot::channel();
    builder.save_file(move |path| {
        let _ = tx.send(path);
    });
    rx.await.ok().flatten()
}

/// Show a native folder picker and return the chosen directory, or `None` if the
/// user cancelled. Used to choose the watched folder.
pub async fn pick_folder<R: Runtime>(app: &AppHandle<R>) -> Result<Option<PathBuf>> {
    let (tx, rx) = oneshot::channel();
    app.dialog().file().pick_folder(move |path| {
        let _ = tx.send(path);
    });
    let picked = rx.await.ok().flatten();
    picked.map(into_path).transpose()
}

/// A dialog selection as a filesystem path.
fn into_path(path: FilePath) -> Result<PathBuf> {
    Ok(path.into_path().map_err(tauri_plugin_dialog::Error::from)?)
}

/// Reads `path` as a [`PickedFile`], refusing one over `max_bytes`.
pub(crate) fn read_file(path: &Path, max_bytes: Option<u64>) -> Result<PickedFile> {
    let data = read_bounded(path, max_bytes)?;
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("file")
        .to_owned();
    Ok(PickedFile { name, data })
}
