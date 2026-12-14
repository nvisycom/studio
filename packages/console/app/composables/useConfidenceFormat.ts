/**
 * Confidence is a 0–1 fraction everywhere (findings, audit events, policy
 * thresholds) and is shown as one, to two decimals in the active locale
 * ("0.85", "0,85").
 */
export function useConfidenceFormat() {
	const { locale } = useI18n();
	const formatter = computed(
		() =>
			new Intl.NumberFormat(locale.value, {
				minimumFractionDigits: 2,
				maximumFractionDigits: 2,
			}),
	);
	return (value: number) => formatter.value.format(value);
}
