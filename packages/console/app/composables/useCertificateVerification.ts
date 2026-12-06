import { NvisyApiError } from "@nvisy/sdk";
import type { CertificateVerification } from "@nvisy/sdk/datatypes";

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
	const { baseUrl } = useApiBaseUrl();

	const q = useQuery<CertificateVerification | null>({
		// Keyed on the server too: the same reference on another server is
		// another certificate.
		key: () => [
			"certificate-verification",
			baseUrl.value,
			toValue(reference) ?? "",
		],
		query: async () => {
			try {
				const { data, response } = await guest.value.api.GET(
					"/certificates/{reference}",
					{ params: { path: { reference: toValue(reference) ?? "" } } },
				);
				if (!data) throw new Error(response.statusText);
				return data;
			} catch (error) {
				// No certificate has that reference; anything else can be retried.
				if (error instanceof NvisyApiError && error.statusCode === 404)
					return null;
				throw error;
			}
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
