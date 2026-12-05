import type { FileServiceProvider } from "@nvisy/sdk/datatypes";

/**
 * Cloud file-service providers connected over OAuth (Google Drive, Dropbox,
 * OneDrive, Box). These differ from object stores and LLMs: they carry no
 * user-entered credentials, so they are connected by redirecting the user to
 * the provider's `authorizeUrl` (see `startFileServiceOAuth`) rather than
 * through a credential form. Derived from the SDK's `FileServiceProvider` type.
 */
export type FileProvider = FileServiceProvider;

/**
 * Maps an explore-page card id to the OAuth file-service provider it connects.
 * Cards without an entry are not file-service providers.
 */
export const PROVIDER_CARD_TO_FILE_SERVICE: Record<string, FileProvider> = {
	"google-drive": "google_drive",
	dropbox: "dropbox",
	onedrive: "one_drive",
	box: "box",
};

/** The file-service provider for a card id, or null if it is not one. */
export function fileServiceForCard(cardId: string): FileProvider | null {
	return PROVIDER_CARD_TO_FILE_SERVICE[cardId] ?? null;
}

/** Icon path (under `public/integration/`) for each file-service provider. */
export const FILE_SERVICE_ICONS: Record<FileProvider, string> = {
	google_drive: "/integration/google-drive.svg",
	dropbox: "/integration/dropbox.svg",
	one_drive: "/integration/microsoft-onedrive.svg",
	box: "/integration/box.svg",
};

/** Human-readable name for each file-service provider. */
export const FILE_SERVICE_LABELS: Record<FileProvider, string> = {
	google_drive: "Google Drive",
	dropbox: "Dropbox",
	one_drive: "OneDrive",
	box: "Box",
};
