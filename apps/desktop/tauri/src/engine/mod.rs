//! On-device detection and redaction behind the web layer's engine seam.
//!
//! The shared UI runs detection and redaction through a host seam; on the web
//! that seam calls the hosted server, and on desktop the commands here fill it
//! with an in-process [`LocalEngine`] so a document's bytes never leave the
//! machine. The engine is built once at startup and shared (it is `Arc`-backed),
//! and each command drives one analyze / anonymize against it.

use sha2::{Digest, Sha256};
use studio_elide::{
    Document, DocumentContext, EditSet, HiddenContentPolicy, KeyConfig, LocalEngine, PendingReport,
    Policy, Redaction, ReportSummary, RequestContext,
};
use tauri::State;

use crate::documents::WorkspaceFolders;
use crate::error::Result;
use crate::files::read_bounded;

/// A reference to a document on disk: the workspace it belongs to and the file's
/// path within that workspace's bound folder. The engine resolves the folder from
/// the id (never a caller-supplied path) and reads the bytes itself, so no
/// document bytes cross the IPC boundary and one workspace can't read another's.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocRef {
    workspace_id: String,
    path: String,
}

/// The hard cap on a document analyzed on-device. Bounds the memory and time of
/// one detection, and enforces the "bound document size before detection"
/// mitigation for the quick-xml advisory on the folder-workspace path (which
/// doesn't go through the drop/upload cap). 512 MiB is generous for the lawyer
/// audience's documents while keeping a crafted input from running unbounded.
const MAX_DETECT_BYTES: u64 = 512 * 1024 * 1024;

/// Who an on-device redaction names as having made the review decisions and
/// run it. Local mode has no signed-in account, so the app names itself, as an
/// unattended service does.
const LOCAL_ACTOR: &str = "Nvisy Desktop";

/// The on-device engine, managed so every command shares one configured lineup.
///
/// Built with the built-in local lineup (pattern recognizers plus language
/// detection, no remote enrichment); the deployment-TOML-configured lineup is a
/// later step.
pub struct EngineState {
    engine: LocalEngine,
}

impl Default for EngineState {
    fn default() -> Self {
        Self {
            engine: LocalEngine::local(),
        }
    }
}

/// Read a document's bytes from its workspace's bound folder, size-bounded, on
/// the blocking pool.
///
/// The document already lives on disk in the folder, so the engine reads it
/// itself rather than receiving the bytes over IPC — no multi-MB payload crosses
/// the webview boundary in either direction.
async fn read_document(folders: &WorkspaceFolders, doc: &DocRef) -> Result<Vec<u8>> {
    let resolved = folders.resolve_path(&doc.workspace_id, &doc.path)?;
    crate::blocking(move || read_bounded(&resolved, Some(MAX_DETECT_BYTES))).await
}

/// Detect over one document on-device, returning the pending report and its
/// summary.
///
/// The document is read from disk (`workspaceId` + relative `path`, the
/// workspace's bound folder); its name's extension selects the codec. `policies` are the
/// detection intent (the same inline policy shape the server takes). `context` is
/// the optional asserted scope (languages, jurisdictions, tags); omitted means
/// the recognizers' own defaults. `hiddenContent` says what becomes of each kind
/// of hidden content; omitted strips it all.
///
/// The summary is the one the hosted server returns for a detection's entities,
/// so the shared UI reviews it unchanged; the pending report goes back to
/// [`redact`] as is.
#[tauri::command]
pub async fn detect(
    engine: State<'_, EngineState>,
    folders: State<'_, WorkspaceFolders>,
    request: DetectRequest,
) -> Result<Detected> {
    let bytes = read_document(&folders, &request.document).await?;
    let name = file_name(&request.document.path);
    let mut context = request.context.map_or_else(RequestContext::new, |context| {
        RequestContext::new().with_context(context)
    });
    if let Some(policy) = request.hidden_content {
        context = context.with_hidden_content_policy(policy);
    }

    let analyzed = engine
        .engine
        .analyze(Document::new(name, bytes), request.policies, context)
        .await?;
    let summary = LocalEngine::summarize(&analyzed.pending)?;
    Ok(Detected {
        pending: analyzed.pending,
        summary,
    })
}

/// What [`detect`] runs, and on which document.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectRequest {
    /// The input document, read from disk (`workspaceId` + relative `path`).
    document: DocRef,
    /// The policies to detect under.
    policies: Vec<Policy>,
    /// What the caller asserts about the document (jurisdictions, languages).
    context: Option<DocumentContext>,
    /// What becomes of each kind of hidden content.
    hidden_content: Option<HiddenContentPolicy>,
}

/// What [`detect`] found in a document.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detected {
    /// What detection found, each entity with its trail: what [`redact`] takes
    /// back, unchanged.
    pending: PendingReport,
    /// The pending report's entities without their trails, the ones detection
    /// dropped left out: what the reviewer sees.
    summary: ReportSummary,
}

/// The base file name of a folder-relative path (the part after the last `/`).
fn file_name(path: &str) -> String {
    path.rsplit('/').next().unwrap_or(path).to_owned()
}

/// What [`redact`] applies, and to which document.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactRequest {
    /// The input document, read from disk (`workspaceId` + relative `path`).
    document: DocRef,
    /// The same policies detection ran.
    policies: Vec<Policy>,
    /// The serialized pending report a prior [`detect`] produced. A
    /// [`PendingReport`] is not directly deserializable, so it arrives as JSON
    /// and is read back through elide's built-in schema.
    pending: serde_json::Value,
    /// The reviewer's decisions, folded into the pending report before
    /// redacting (the engine validates and applies them, as the server does).
    edits: Option<EditSet>,
    /// The secret for keyed operators (HMAC, AES) when a policy uses one.
    key: Option<KeyConfig>,
}

/// The redacted output of [`redact`]: the output file's folder-relative path and
/// the SHA-256 of what was written, so the frontend can tell later whether the
/// file is still this redaction's. The bytes stay on disk; the frontend reads
/// them back through `documents_read` when the user downloads.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Redacted {
    /// Path of the output relative to the workspace folder.
    path: String,
    /// Lower-case hex SHA-256 of the output's bytes.
    sha256: String,
}

/// Redact one document on-device from a prior detection's pending report,
/// writing the redacted output as a sibling in the workspace folder (replacing
/// an earlier redaction's) and returning its path and digest.
#[tauri::command]
pub async fn redact(
    engine: State<'_, EngineState>,
    folders: State<'_, WorkspaceFolders>,
    request: RedactRequest,
) -> Result<Redacted> {
    let bytes = read_document(&folders, &request.document).await?;
    let name = file_name(&request.document.path);
    let pending = LocalEngine::deserialize_pending(request.pending)?;

    let redaction = Redaction {
        policies: request.policies,
        pending,
        edits: request.edits,
        key: request.key,
        by: LOCAL_ACTOR.to_owned(),
    };
    let redacted = engine
        .engine
        .anonymize(Document::new(name, bytes), redaction)
        .await?;

    // Write the output beside the input (same relative directory), under the
    // engine's chosen name.
    let out_name = redacted.name.to_string();
    let path = match request.document.path.rsplit_once('/') {
        Some((dir, _)) => format!("{dir}/{out_name}"),
        None => out_name,
    };
    let out_abs = folders.resolve_path(&request.document.workspace_id, &path)?;
    let sha256 = crate::blocking(move || {
        let bytes = redacted.bytes.as_ref();
        std::fs::write(&out_abs, bytes)?;
        Ok(format!("{:x}", Sha256::digest(bytes)))
    })
    .await?;

    Ok(Redacted { path, sha256 })
}
