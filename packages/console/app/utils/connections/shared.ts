import type { SyncDeletionPolicy, SyncMode } from "@nvisy/sdk/datatypes";
import type { FileProvider } from "./fileservice";
import type { LlmProvider } from "./llm";
import type { StorageProvider } from "./storage";
import { FILE_SERVICE_ICONS, FILE_SERVICE_LABELS } from "./fileservice";
import { LLM_PROVIDERS } from "./llm";
import { STORAGE_PROVIDER_ICONS, STORAGE_PROVIDER_LABELS } from "./storage";

/** Sync directions offered in the connect dialog. */
export const SYNC_MODES: SyncMode[] = ["import", "export"];
/** Deletion policies offered when a source object disappears. */
export const DELETION_POLICIES: SyncDeletionPolicy[] = ["ignore", "delete"];

/** A credential field rendered in the connect dialog. */
export interface CredentialField {
	/** Key on the provider's credentials object. */
	key: string;
	/** i18n key for the field label (under `connections.dialogs.connect.fields`). */
	labelKey: string;
	required: boolean;
	/** Render as a multi-line textarea (e.g. a JSON key blob). */
	multiline?: boolean;
	/** Mask the input (secrets). */
	secret?: boolean;
	/**
	 * Render as a select over these choices instead of a text input. Each label
	 * resolves under the same prefix as field labels.
	 */
	options?: { value: string; labelKey: string }[];
	/** The value a select field takes before the user picks one. */
	default?: string;
	/**
	 * Show (and validate) this field only while another field holds `value`, for
	 * credentials that are one of several shapes (e.g. Azure key vs. SAS token).
	 */
	showWhen?: { key: string; value: string };
}

/** A field's current value, falling back to its default. */
export function credentialValue(
	field: CredentialField,
	values: Record<string, string>,
): string | undefined {
	return values[field.key] ?? field.default;
}

/** The fields to render and validate for the current values. */
export function visibleCredentialFields(
	fields: CredentialField[],
	values: Record<string, string>,
): CredentialField[] {
	return fields.filter((field) => {
		if (!field.showWhen) return true;
		const { key, value } = field.showWhen;
		const controller = fields.find((f) => f.key === key);
		const current = controller
			? credentialValue(controller, values)
			: values[key];
		return current === value;
	});
}

/** Whether every visible required field has a value. */
export function credentialsComplete(
	fields: CredentialField[],
	values: Record<string, string>,
): boolean {
	return visibleCredentialFields(fields, values).every(
		(f) => !f.required || !!credentialValue(f, values)?.trim(),
	);
}

/** Icon path for a provider tag (LLM, storage, or file service), or null. */
export function providerIcon(provider: string): string | null {
	return (
		LLM_PROVIDERS[provider as LlmProvider]?.icon ??
		STORAGE_PROVIDER_ICONS[provider as StorageProvider] ??
		FILE_SERVICE_ICONS[provider as FileProvider] ??
		null
	);
}

/** Display label for a provider tag (LLM, storage, or file service), else the raw tag. */
export function providerLabel(provider: string): string {
	return (
		LLM_PROVIDERS[provider as LlmProvider]?.company ??
		STORAGE_PROVIDER_LABELS[provider as StorageProvider] ??
		FILE_SERVICE_LABELS[provider as FileProvider] ??
		provider
	);
}
