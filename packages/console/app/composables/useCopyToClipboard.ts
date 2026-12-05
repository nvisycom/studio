import { toast } from "vue-sonner";

/**
 * Copy text to the clipboard, with `copied` true for a moment afterwards so the
 * button can swap its icon for a check (never its label, so it keeps its size).
 * A denied clipboard (insecure context, permission) shows an error toast.
 */
export function useCopyToClipboard(duration = 1500) {
	const { t } = useI18n();
	const copied = ref(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy(text: string): Promise<boolean> {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			toast.error(t("common.copyFailed"));
			return false;
		}
		copied.value = true;
		clearTimeout(timer);
		timer = setTimeout(() => (copied.value = false), duration);
		return true;
	}

	onScopeDispose(() => clearTimeout(timer));

	return { copied, copy };
}
