import type { CertificateVerification } from "@nvisy/sdk/datatypes";

/** A certificate reference as written: `CERT-` and eight digits. */
const REFERENCE = /^CERT-\d{8}$/;

/**
 * Normalize what someone typed or pasted into a certificate reference. Accepts
 * the full `CERT-12345678`, any letter case, surrounding whitespace, and the
 * bare eight digits; anything else is `null`.
 */
export function normalizeCertificateReference(input: string): string | null {
	const value = input.trim().toUpperCase();
	const reference = /^\d{8}$/.test(value) ? `CERT-${value}` : value;
	return REFERENCE.test(reference) ? reference : null;
}

/**
 * Verify a redaction certificate by its public reference, with no account. The
 * result is `null` when no certificate has that reference.
 *
 * Runs on the pre-auth guest client, which has no certificates service, so it
 * calls the public route through the client's typed API.
 */
export function useCertificateVerification(
	reference: MaybeRefOrGetter<string | null>,
) {
	const { guest } = useGuestClient();

	const q = useQuery<CertificateVerification | null>({
		key: () => ["certificate-verification", toValue(reference) ?? ""],
		query: async () => {
			const { data, error, response } = await guest.value.api.GET(
				"/certificates/{reference}",
				{ params: { path: { reference: toValue(reference) ?? "" } } },
			);
			if (response.status === 404) return null;
			if (error || !data) throw new Error(response.statusText);
			return data;
		},
		enabled: () => !!toValue(reference),
		// A certificate's status can still change (a review approves it, or
		// another redaction replaces it), so a revisit refetches.
		staleTime: 30_000,
	});

	return {
		verification: q.data,
		isLoading: q.isLoading,
		error: q.error,
		refresh: q.refresh,
	};
}
