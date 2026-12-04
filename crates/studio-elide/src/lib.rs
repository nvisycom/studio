#![forbid(unsafe_code)]
#![cfg_attr(docsrs, feature(doc_cfg))]
#![doc = include_str!("../README.md")]

mod engine;

pub use crate::engine::{LocalEngine, Redaction};

// The elide types a host needs to drive a call, re-exported so it reaches them
// through this crate alone rather than depending on `elide-runtime` directly:
// the document and audit, the policy / request-context / key inputs, the result
// and error types, and the `governance` (policy schema) and `provider` modules.
pub use elide_runtime::elide::{Error, ErrorKind, Result};
pub use elide_runtime::file::Document;
pub use elide_runtime::governance::policy::Policy;
pub use elide_runtime::provider::{DocumentContext, KeyConfig, RequestContext};
pub use elide_runtime::review::EditSet;
pub use elide_runtime::{Analyzed, Audit};
pub use elide_runtime::{governance, provider};
