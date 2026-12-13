import type { Retention, RetentionSettings } from "@nvisy/sdk/datatypes";

/**
 * Shared model for the workspace retention form (used by the create-workspace
 * sheet and the workspace-settings Data page). A `Retention` is a discriminated
 * union: `ephemeral` (don't keep) or `persistent` (keep N days). The form
 * flattens it to a `mode` plus a day count that only `persistent` reads, so
 * switching modes keeps the last entered number around.
 */

export type RetentionMode = Retention["mode"];

export interface RetentionField {
	mode: RetentionMode;
	days: number;
}

/** Retention mode options, in display order. */
export const RETENTION_MODES: RetentionMode[] = ["ephemeral", "persistent"];

/** The retention scopes a workspace configures. */
export const RETENTION_TARGETS = [
	"auditLogs",
	"intermediates",
	"originalDocuments",
	"redactedDocuments",
] as const;
export type RetentionTarget = (typeof RETENTION_TARGETS)[number];

/** The full per-target retention state the form edits. */
export type RetentionForm = Record<RetentionTarget, RetentionField>;

/** Every scope's retention, as the form builds it for `WorkspaceSettings`. */
export type RetentionValues = Record<RetentionTarget, Retention>;

/** The day count a scope starts at when it's switched to `persistent`. */
const DEFAULT_DAYS = 30;

/** SDK `Retention` -> editable field (used when loading existing settings). */
export function retentionToField(r: Retention): RetentionField {
	return r.mode === "persistent"
		? { mode: "persistent", days: r.days }
		: { mode: r.mode, days: DEFAULT_DAYS };
}

/** Editable field -> SDK `Retention` (used when building the save payload). */
export function fieldToRetention(f: RetentionField): Retention {
	return f.mode === "persistent"
		? { mode: "persistent", days: f.days }
		: { mode: "ephemeral" };
}

/** The whole form -> the SDK retention object for `WorkspaceSettings`. */
export function formToRetention(form: RetentionForm): RetentionValues {
	return {
		auditLogs: fieldToRetention(form.auditLogs),
		intermediates: fieldToRetention(form.intermediates),
		originalDocuments: fieldToRetention(form.originalDocuments),
		redactedDocuments: fieldToRetention(form.redactedDocuments),
	};
}

/**
 * An existing SDK retention object -> the editable form. Every scope is optional
 * on `RetentionSettings` (and the whole object may be absent); a missing scope
 * is "ephemeral", matching the server's default.
 */
const EPHEMERAL: Retention = { mode: "ephemeral" };
export function retentionToForm(r?: RetentionSettings): RetentionForm {
	return {
		auditLogs: retentionToField(r?.auditLogs ?? EPHEMERAL),
		intermediates: retentionToField(r?.intermediates ?? EPHEMERAL),
		originalDocuments: retentionToField(r?.originalDocuments ?? EPHEMERAL),
		redactedDocuments: retentionToField(r?.redactedDocuments ?? EPHEMERAL),
	};
}

/** A fresh form with the server's default: every scope "ephemeral". */
export function defaultRetentionForm(): RetentionForm {
	return retentionToForm();
}

/**
 * Structural equality for two `Retention` values — same mode, and same day
 * count when the mode is "persistent". Avoids JSON.stringify, whose key order differs
 * between the form-built object and the SDK's, which made the form look dirty.
 */
export function retentionEquals(a: Retention, b: Retention): boolean {
	if (a.mode !== b.mode) return false;
	return a.mode === "persistent" && b.mode === "persistent"
		? a.days === b.days
		: true;
}

/** Whether two full retention objects match scope by scope. */
export function retentionValuesEqual(
	a: RetentionValues,
	b: RetentionValues,
): boolean {
	return RETENTION_TARGETS.every((target) =>
		retentionEquals(a[target], b[target]),
	);
}
