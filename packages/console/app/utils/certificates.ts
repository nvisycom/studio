import type {
	CertificateApproval,
	CertificateStatus,
} from "@nvisy/sdk/datatypes";

/**
 * A label as a certificate prints it: its key, as lowercase words
 * (`email_address` → "email address"). The public verify page has no account
 * to read the label catalog with, so both certificate views write it this way.
 */
export function certificateLabel(ref: string): string {
	return ref.replace(/[_-]+/g, " ").trim().toLowerCase();
}

/** Label counts as findings-table rows, most frequent first. */
export function certificateLabelRows(
	counts: Iterable<[string, number]>,
): { key: string; label: string; count: number }[] {
	return [...counts]
		.map(([label, count]) => ({
			key: label,
			label: certificateLabel(label),
			count,
		}))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * A certificate's link on the public verify page, on the web app (the desktop
 * app's own origin isn't reachable by a recipient).
 */
export function certificateVerifyUrl(reference: string): string {
	const base = useRuntimeConfig().public.webAppUrl || window.location.origin;
	return new URL(`/verify/${reference}`, base).toString();
}

/** How a certificate's status reads: settled, waiting on a review, or replaced. */
export type CertificateTone = "done" | "pending" | "superseded";

/**
 * What a certificate shows for where it stands: its tone and the key under
 * `certificates.state`. `status` is the one status the PDF prints; `approval`
 * tells an approved redaction apart from one that needed no review, and one
 * awaiting a review from one with a finding nobody checked.
 */
export function certificateState(
	status: CertificateStatus,
	approval: CertificateApproval,
): { tone: CertificateTone; key: string } {
	if (status === "superseded") return { tone: "superseded", key: "superseded" };
	if (status === "complete")
		return {
			tone: "done",
			key: approval === "approved" ? "approved" : "complete",
		};
	return {
		tone: "pending",
		key: approval === "pending" ? "pending" : "needsReview",
	};
}
