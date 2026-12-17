//! The on-device redaction engine.

use elide_runtime::elide::schema::Schema;
use elide_runtime::provider::Provider;
use elide_runtime::provider::deployment::Deployment;
use elide_runtime::{AnonymizeRequest, Engine};

use crate::{
    AnalyzedDocument, Document, EditSet, Error, ErrorKind, KeyConfig, PendingReport, Policy,
    ReportSummary, RequestContext, Result,
};

/// What one [`LocalEngine::anonymize`] applies to a document.
pub struct Redaction {
    /// The policies to redact under, in precedence order: the same set the
    /// detection ran with, unless a change is intended.
    pub policies: Vec<Policy>,
    /// The pending report a prior [`analyze`](LocalEngine::analyze) produced.
    pub pending: PendingReport,
    /// The reviewer's decisions (keep / suppress / add / retag), if any.
    pub edits: Option<EditSet>,
    /// The secret for keyed operators (HMAC, AES), when a policy uses one.
    pub key: Option<KeyConfig>,
    /// Who made the decisions and ran the redaction, as each entity's trail and
    /// the certificate record it. Must not be blank.
    pub by: String,
}

/// The on-device redaction engine.
///
/// Cheaply cloneable: the underlying [`Engine`] is `Arc`-backed, so every clone
/// shares one configured codec registry and recognizer lineup. Hold one for the
/// app's lifetime and clone it per request.
#[derive(Clone)]
#[must_use = "a LocalEngine does nothing until you analyze or anonymize with it"]
pub struct LocalEngine {
    engine: Engine,
}

impl LocalEngine {
    /// Builds the engine with the built-in local lineup and no remote
    /// enrichment — pattern recognizers and language detection only.
    ///
    /// The deployment-TOML-configured lineup (the operator's NER/LLM/STT/OCR
    /// providers) is a later step; this is the lineup that needs no config.
    pub fn local() -> Self {
        Self {
            engine: Engine::new(Provider::new(Deployment::default())),
        }
    }

    /// Reads a [`PendingReport`] back from its serialized form.
    ///
    /// A pending report is `Serialize` but not `Deserialize`: its report tags
    /// entity groups by modality name, so it is read back through elide's
    /// schema registry of every built-in modality. The frontend sends a
    /// detection's pending report back as JSON for redaction; this turns it
    /// back into a [`PendingReport`] the engine can apply. Its digest isn't
    /// checked: the pending report never leaves this machine, and redaction
    /// still refuses a document other than the one analyzed.
    ///
    /// # Errors
    ///
    /// - A [`MalformedInput`](ErrorKind::MalformedInput) error if the value is
    ///   not a well-formed serialized pending report, or an entity's trail does
    ///   not verify.
    pub fn deserialize_pending(pending: serde_json::Value) -> Result<PendingReport> {
        Schema::builtin().read_unchecked(pending)
    }

    /// Summarizes a pending report's entities for review: each without its
    /// trail, the ones detection dropped left out, the same summary the server
    /// returns for a detection.
    ///
    /// # Errors
    ///
    /// - A [`Processing`](ErrorKind::Processing) error if the report holds a
    ///   part of a modality the runtime does not handle. This engine wrote the
    ///   report, so that is a fault on this side rather than in the request.
    pub fn summarize(pending: &PendingReport) -> Result<ReportSummary> {
        ReportSummary::of(&pending.report).map_err(|err| Error::new(ErrorKind::Processing, err))
    }

    /// Detects over one document, returning the reviewable [`AnalyzedDocument`].
    ///
    /// Runs on a blocking thread; see the crate docs for why.
    ///
    /// # Errors
    ///
    /// - A [`Processing`](ErrorKind::Processing) error if the blocking task
    ///   panics or is cancelled.
    /// - Any error [`Engine::analyze`] itself produces (an unsupported or
    ///   undecodable document, a recognizer backend failure).
    pub async fn analyze(
        &self,
        document: Document,
        policies: Vec<Policy>,
        request: RequestContext,
    ) -> Result<AnalyzedDocument> {
        self.on_blocking(move |engine| async move {
            engine.analyze(document, &policies, &request).await
        })
        .await
    }

    /// Redacts one document as `redaction` describes, returning the redacted
    /// bytes as a new [`Document`].
    ///
    /// The reviewer's edits are folded into the pending report first, as the
    /// server does, so a reviewer is never told a decision took effect when the
    /// document says otherwise.
    ///
    /// Runs on a blocking thread; see the crate docs for why.
    ///
    /// # Errors
    ///
    /// - A [`MalformedInput`](ErrorKind::MalformedInput) error if an edit does
    ///   not apply to the pending report (it names an entity the report does
    ///   not carry, contradicts itself, or targets the wrong modality).
    /// - A [`Processing`](ErrorKind::Processing) error if the blocking task
    ///   panics or is cancelled.
    /// - Any error [`Engine::anonymize`] itself produces (a pending report that
    ///   describes no analyzed document, a document other than the one
    ///   analyzed, a keyed operator with no key, a blank `by`).
    pub async fn anonymize(
        &self,
        document: Document,
        mut redaction: Redaction,
    ) -> Result<Document> {
        // `apply` checks every edit before recording any, so a set that cannot
        // land in full lands not at all.
        if let Some(edits) = redaction.edits.take() {
            edits
                .apply(&mut redaction.pending.report, &redaction.by)
                .map_err(|err| Error::new(ErrorKind::MalformedInput, err))?;
        }

        self.on_blocking(move |engine| async move {
            let request = AnonymizeRequest {
                policies: &redaction.policies,
                key: redaction.key.as_ref(),
                by: &redaction.by,
            };
            let anonymized = engine
                .anonymize(document, redaction.pending, &request)
                .await?;
            Ok(anonymized.document)
        })
        .await
    }

    /// Drives `work` on a blocking thread against a clone of the engine.
    ///
    /// The clone is cheap (the engine is `Arc`-backed) and shares one configured
    /// lineup. The future is polled on the current runtime's handle so a
    /// model-backed lineup's network I/O still reaches the reactor, while the
    /// local lineup runs to completion on the first poll off the async workers.
    async fn on_blocking<F, Fut, T>(&self, work: F) -> Result<T>
    where
        F: FnOnce(Engine) -> Fut + Send + 'static,
        Fut: Future<Output = Result<T>>,
        T: Send + 'static,
    {
        let engine = self.engine.clone();
        let handle = tokio::runtime::Handle::current();
        tokio::task::spawn_blocking(move || handle.block_on(work(engine)))
            .await
            .map_err(|err| Error::new(ErrorKind::Processing, err))?
    }
}
