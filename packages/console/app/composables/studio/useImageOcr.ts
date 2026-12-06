import type { MaybeRefOrGetter } from "vue";
import type { ImageLayout } from "#console/composables/studio/useImageLayout";
import type { StudioDetectionPhase } from "#console/composables/studio/useStudioDetection";

/**
 * The image preview's optional OCR overlay, from a complete detection's
 * enrichment intermediates (the same ones the audio transcript reads). Null
 * when there are none, or no image artifact among them.
 */
export function useImageOcr(args: {
	detectionId: MaybeRefOrGetter<string | null>;
	phase: MaybeRefOrGetter<StudioDetectionPhase>;
	isImage: MaybeRefOrGetter<boolean>;
}) {
	const { intermediates } = useDetectionIntermediates(() =>
		toValue(args.phase) === "complete" && toValue(args.isImage)
			? toValue(args.detectionId)
			: null,
	);

	return computed<ImageLayout | null>(() => {
		const body = soleArtifactPart(intermediates.value);
		return body?.modality === "image" ? toImageLayout(body.artifact) : null;
	});
}
