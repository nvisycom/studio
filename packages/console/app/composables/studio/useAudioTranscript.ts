import type { MaybeRefOrGetter } from "vue";
import type { AudioTranscriptState } from "#console/components/pages/studio/preview/AudioView.vue";
import type { StudioDetectionPhase } from "#console/composables/studio/useStudioDetection";

/**
 * The audio preview's transcript, from a complete detection's enrichment
 * intermediates. A transcript is optional, so a missing or empty one is a state
 * the panel explains, never an error:
 *
 * - `hidden`      — no complete detection of an audio file yet, or it's loading.
 * - `unavailable` — no intermediates, none with an audio artifact, or they
 *                   failed to load.
 * - `empty`       — a transcript with no speech.
 * - `ready`       — the transcript, with segments.
 */
export function useAudioTranscript(args: {
	detectionId: MaybeRefOrGetter<string | null>;
	phase: MaybeRefOrGetter<StudioDetectionPhase>;
	isAudio: MaybeRefOrGetter<boolean>;
}) {
	const applies = () =>
		toValue(args.phase) === "complete" && toValue(args.isAudio);
	const { intermediates, isPending, error } = useDetectionIntermediates(() =>
		applies() ? toValue(args.detectionId) : null,
	);

	return computed<AudioTranscriptState>(() => {
		if (!applies() || !toValue(args.detectionId)) return { kind: "hidden" };
		if (error.value) return { kind: "unavailable" };
		if (isPending.value) return { kind: "hidden" };
		const body = soleArtifactPart(intermediates.value);
		if (body?.modality !== "audio") return { kind: "unavailable" };
		return body.artifact.segments.some((s) => s.text.trim().length > 0)
			? { kind: "ready", transcript: body.artifact }
			: { kind: "empty" };
	});
}
