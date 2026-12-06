//! The on-device entity store, wired to the Tauri shell.
//!
//! The store itself is the Tauri-agnostic `studio-sqlite` crate, which exposes one
//! typed repository per entity. The web layer's local repository calls generic
//! `store_*` commands naming a collection; this module resolves the collection
//! to its typed repository and forwards the call. Each command passes the
//! entity's JSON body opaquely — nothing here parses a body.

use serde::Deserialize;
use studio_sqlite::{ListQuery, Page, Record, Store};
use tauri::{AppHandle, Manager, Runtime, State};

use crate::error::Result;

/// The database file name, created under the app's data directory.
const DB_FILE: &str = "store.db";

/// Opens the on-device store under the app's data directory, creating the
/// directory if needed.
///
/// # Errors
///
/// If the data directory can't be resolved or created, or the store can't be
/// opened.
pub async fn open<R: Runtime>(app: &AppHandle<R>) -> Result<Store> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    Ok(Store::open(dir.join(DB_FILE)).await?)
}

/// Expands `$callback!` with every collection the store holds, as
/// `Variant => accessor` pairs (the [`Collection`] variant and the [`Store`]
/// method returning its typed repository), after the callback's own arguments.
/// The one list both the [`Collection`] enum and [`dispatch!`] are built from.
macro_rules! collections {
    ($callback:ident! { $($args:tt)* }) => {
        $callback! { $($args)*;
            Policies => policies,
            Scopes => scopes,
            Matchers => matchers,
            Pipelines => pipelines,
            Labels => labels,
            Detections => detections,
            Redactions => redactions,
            Workspaces => workspaces,
            Documents => documents,
        }
    };
}

/// Declares [`Collection`] from the [`collections!`] list.
macro_rules! collection_enum {
    (; $($variant:ident => $accessor:ident,)*) => {
        /// A collection the web layer's local repository names, one per entity
        /// table. An unknown name fails to deserialize, so it never reaches a
        /// command body.
        #[derive(Clone, Copy, Deserialize)]
        #[serde(rename_all = "lowercase")]
        pub enum Collection {
            $($variant,)*
        }
    };
}

collections!(collection_enum! {});

/// Runs `$op` with `$repo` bound to the typed repository for `$collection`.
///
/// Every repository is a distinct type, so the operation is expanded once per
/// collection rather than called through a shared trait object.
macro_rules! dispatch {
    ($store:expr, $collection:expr, |$repo:ident| $op:expr) => {
        collections!(dispatch_arms! { $store, $collection, |$repo| $op })
    };
}

/// The `match` [`dispatch!`] expands to, one arm per collection.
macro_rules! dispatch_arms {
    ($store:expr, $collection:expr, |$repo:ident| $op:expr; $($variant:ident => $accessor:ident,)*) => {
        match $collection {
            $(Collection::$variant => {
                let $repo = $store.$accessor();
                $op
            })*
        }
    };
}

/// Lists one page of a collection's records, newest first, optionally scoped to
/// a workspace. `query.after` resumes from a previous page's `nextCursor`.
#[tauri::command]
pub async fn store_list(
    store: State<'_, Store>,
    collection: Collection,
    query: ListQuery,
) -> Result<Page> {
    Ok(dispatch!(store, collection, |repo| repo.list(query).await)?)
}

/// Fetches one record by id, or `None` if absent.
#[tauri::command]
pub async fn store_get(
    store: State<'_, Store>,
    collection: Collection,
    id: String,
) -> Result<Option<Record>> {
    Ok(dispatch!(store, collection, |repo| repo.get(&id).await)?)
}

/// Inserts a record, or replaces the one with the same id.
#[tauri::command]
pub async fn store_upsert(
    store: State<'_, Store>,
    collection: Collection,
    record: Record,
) -> Result<()> {
    Ok(dispatch!(store, collection, |repo| repo
        .upsert(record)
        .await)?)
}

/// Deletes a record by id. A no-op if it is absent.
#[tauri::command]
pub async fn store_delete(
    store: State<'_, Store>,
    collection: Collection,
    id: String,
) -> Result<()> {
    Ok(dispatch!(store, collection, |repo| repo.delete(&id).await)?)
}
