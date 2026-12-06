import type {
	WorkspaceRedactionCertificate,
	WorkspaceRedactionResult,
} from "@nvisy/sdk/datatypes";

/**
 * Redactions of the active workspace. A redaction is what applying a
 * detection's policies, with any reviewer edits, produces: the redacted output
 * file and its certificate. Detections are {@link useDetections}'.
 */
export function useRedactions() {
	const { requireContext } = useWorkspaceContext();
	const { saveBlob } = useFileDownload();

	/** Download a redaction's output file, saved under `fileName`. */
	async function downloadOutput(
		outputFileId: string,
		fileName: string,
	): Promise<void> {
		const { client, workspaceId } = requireContext();
		const response = await client.documents.downloadDocument(
			workspaceId,
			outputFileId,
		);
		await saveBlob(await response.blob(), fileName);
	}

	return { downloadOutput };
}

/**
 * The redactions of a document — every redaction produced from any detection
 * that analyzed it, most recent first. Used by the review detail page's
 * Redactions tab (the review is scoped to a single document).
 */
export function useDocumentRedactions(documentId: MaybeRef<string>) {
	const q = workspaceQuery<WorkspaceRedactionResult[]>(
		"document-redactions",
		async ({ client, workspaceId }) => {
			const page = await client.redactions.listRedactions(workspaceId, {
				documentId: toValue(documentId),
			});
			return page.items;
		},
		{
			extraKey: () => [toValue(documentId)],
			enabled: () => !!toValue(documentId),
			staleTime: 0,
		},
	);

	return {
		redactions: computed(() => q.data.value ?? []),
		isLoading: q.isLoading,
		error: q.error,
		refresh: q.refresh,
	};
}

/**
 * A redaction's certificate: what it withheld and left visible and why, the
 * files it read and wrote by digest, the policies it ran under, and every
 * reviewer decision behind it, with the accounts it names resolved. Also
 * downloads the certificate as the PDF the recipient is handed.
 */
export function useRedactionCertificate(redactionId: MaybeRefOrGetter<string>) {
	const { requireContext } = useWorkspaceContext();
	const { saveBlob } = useFileDownload();

	const q = workspaceQuery<WorkspaceRedactionCertificate>(
		"redaction-certificate",
		({ client, workspaceId }) =>
			client.redactions.getCertificate(workspaceId, toValue(redactionId)),
		{
			extraKey: () => [toValue(redactionId)],
			enabled: () => !!toValue(redactionId),
		},
	);

	/** Download the certificate PDF, saved under `fileName`. */
	async function downloadPdf(fileName: string): Promise<void> {
		const { client, workspaceId } = requireContext();
		const response = await client.redactions.downloadCertificate(
			workspaceId,
			toValue(redactionId),
		);
		await saveBlob(await response.blob(), fileName);
	}

	return {
		certificate: q.data,
		isLoading: q.isLoading,
		error: q.error,
		refresh: q.refresh,
		downloadPdf,
	};
}
