import type { ReportSummary } from "@nvisy/sdk/datatypes";
import type { MaybeRefOrGetter } from "vue";
import {
	type CategorizedGroup,
	categorize,
	provenance,
} from "#console/composables/studio/useEntities";
import type { StudioEntityView } from "#console/composables/studio/useStudioEntities";
import { tabularPlacement } from "#console/composables/studio/useTextEntities";
import { imageBox } from "#console/composables/studio/useImageEntities";
import { audioSpan } from "#console/composables/studio/useAudioEntities";
import { isHiddenKind } from "#console/utils/hidden-content";

/**
 * The findings in every part of a detection's report but the document's own
 * content (the part the preview shows; see {@link soleReportPart}): an image
 * embedded in a PDF, that image's EXIF, a file inside an archive. Each keeps
 * its own modality and carries the `part` it's in, and that part's `kind` when
 * it isn't body content (an image's metadata); the preview shows none of them.
 * None has a value the studio can read, so each stands alone in the list.
 */
export function usePartEntities(
	report: MaybeRefOrGetter<ReportSummary | null>,
) {
	const { resolveLabel, labelName } = useLabels();

	const entities = computed<StudioEntityView[]>(() => {
		const summary = toValue(report);
		const content = soleReportPart(summary);
		const views: StudioEntityView[] = [];
		for (const part of summary?.parts ?? []) {
			if (part === content) continue;
			const common = (entity: (typeof part.entities)[number]) => ({
				id: entity.id,
				label: entity.label,
				category: resolveLabel(entity.label)?.category ?? null,
				confidence: entity.confidence,
				part: part.id,
				...provenance(entity),
				kind: entity.kind ?? (part.kind === "body" ? undefined : part.kind),
				// Outside the document's own content: hidden content (an image's
				// metadata) or embedded content, never on the preview.
				placement: isHiddenKind(entity.kind ?? part.kind ?? "body")
					? ("hidden" as const)
					: ("embedded" as const),
				reveal: "none" as const,
			});
			switch (part.modality) {
				case "text":
					for (const entity of part.entities) {
						const location = entity.location;
						const span = "span" in location ? location.span : undefined;
						views.push({
							...common(entity),
							modality: "text",
							start: span?.start ?? 0,
							end: span?.end ?? 0,
							decoded: !!span,
						});
					}
					break;
				case "tabular":
					for (const entity of part.entities)
						views.push({
							...tabularPlacement(entity.location),
							...common(entity),
						});
					break;
				case "image":
					for (const entity of part.entities)
						views.push({
							...common(entity),
							modality: "image",
							box: imageBox(entity.location),
						});
					break;
				case "audio":
					for (const entity of part.entities)
						views.push({
							...common(entity),
							modality: "audio",
							span: audioSpan(entity.location),
						});
					break;
			}
		}
		return views;
	});

	const count = computed(() => entities.value.length);

	const categorizedGroups = computed<CategorizedGroup<StudioEntityView>[]>(() =>
		categorize(entities.value, labelName, (item) => ({
			group: item.part?.join("/"),
			location: item.id,
		})),
	);

	return { entities, categorizedGroups, count };
}
