//! The error every command returns.
//!
//! A command's error crosses IPC as its message: the webview only ever shows
//! or logs it, so [`Error`] serializes as its `Display` text.

use std::path::PathBuf;

use serde::{Serialize, Serializer};

/// What can go wrong serving a command.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// A filesystem read or write failed.
    #[error(transparent)]
    Io(#[from] std::io::Error),
    /// Tauri itself failed (an unresolvable app directory, a window call).
    #[error(transparent)]
    Tauri(#[from] tauri::Error),
    /// A native dialog returned something other than a filesystem path.
    #[error(transparent)]
    Dialog(#[from] tauri_plugin_dialog::Error),
    /// The on-device entity store failed.
    #[error(transparent)]
    Store(#[from] studio_sqlite::StoreError),
    /// The watched folder couldn't be watched.
    #[error("could not watch the folder: {0}")]
    Watch(#[from] notify::Error),
    /// The on-device engine failed to detect or redact.
    #[error(transparent)]
    Engine(#[from] studio_elide::Error),
    /// The workspace has no folder bound to it.
    #[error("workspace is not bound to a folder")]
    NotBound,
    /// The workspace is bound, but to another folder; bindings never repoint.
    #[error("workspace is already bound to a different folder")]
    AlreadyBound,
    /// A first bind named a folder the user didn't pick this session.
    #[error("folder was not picked this session")]
    NotPicked,
    /// A path that should be a folder isn't one.
    #[error("not a folder: {}", .0.display())]
    NotAFolder(PathBuf),
    /// A document path is absolute or climbs out with `..`.
    #[error("document path must be relative to the workspace folder")]
    NotRelative,
    /// A document path's last component is a symlink.
    #[error("document path must not be a symlink")]
    Symlink,
    /// A document would be written over a file already at its path.
    #[error("{} already exists", .0.display())]
    Exists(PathBuf),
    /// A document path resolves outside its workspace folder.
    #[error("document path escapes the workspace folder")]
    Escapes,
    /// A file is larger than the limit for what reads it.
    #[error("{} is too large ({size} bytes; limit {limit})", .path.display())]
    TooLarge {
        /// The file.
        path: PathBuf,
        /// Its size, or the bytes read before passing the limit.
        size: u64,
        /// The limit it passed.
        limit: u64,
    },
    /// Shared state was poisoned by a panic while held.
    #[error("{0} unavailable")]
    Poisoned(&'static str),
}

/// A command's result.
pub type Result<T, E = Error> = std::result::Result<T, E>;

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}
