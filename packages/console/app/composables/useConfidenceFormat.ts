/**
 * Confidence is stored as a 0–1 fraction everywhere (findings, audit events,
 * policy thresholds) and always shown as a whole percentage in the active
 * locale ("85%", "85 %").
 */
export function useConfidenceFormat() {
	const { locale } = useI18n();
	const formatter = computed(
		() =>
			new Intl.NumberFormat(locale.value, {
				style: "percent",
				maximumFractionDigits: 0,
			}),
	);
	return (value: number) => formatter.value.format(value);
}

/**
 * A 0–1 fraction as the percentage a policy input edits, exactly (0.145 is
 * 14.5), so saving it untouched stores what was there. Twelve significant
 * digits drop the float noise of the multiplication (14.499999999999998).
 */
export function toConfidencePercent(value: number | undefined) {
	return value === undefined
		? undefined
		: Number((value * 100).toPrecision(12));
}

/**
 * A policy input's percentage back to the stored 0–1 fraction; an empty input
 * clears it.
 */
export function fromConfidencePercent(value: string | number | undefined) {
	if (value === undefined || value === "") return undefined;
	const n = Number(value);
	return Number.isFinite(n) ? n / 100 : undefined;
}
