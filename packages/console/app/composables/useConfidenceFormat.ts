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

/** How sure a detection is, at a glance: 1 (low) to 3 (high). */
export type ConfidenceLevel = 1 | 2 | 3;

/** The lowest confidence at level 2, then level 3. */
const CONFIDENCE_TIERS = [0.6, 0.85] as const;

/** A 0–1 confidence's level, as its dots show it. */
export function confidenceLevel(value: number): ConfidenceLevel {
	if (value >= CONFIDENCE_TIERS[1]) return 3;
	if (value >= CONFIDENCE_TIERS[0]) return 2;
	return 1;
}
