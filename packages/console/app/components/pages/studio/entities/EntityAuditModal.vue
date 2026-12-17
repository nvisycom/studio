<script setup lang="ts">
import {
	ScanText,
	Brain,
	Layers,
	Swords,
	Flag,
	SlidersHorizontal,
	CircleSlash,
	Wand2,
	EyeOff,
	ListChecks,
	CirclePlus,
	TriangleAlert,
	Pencil,
	Languages,
	Circle,
} from "@lucide/vue";
import type { Component } from "vue";
import type { StudioEntityView } from "#console/composables/studio/useStudioEntities";
import {
	Dialog,
	DialogScrollContent,
	DialogHeader,
	DialogTitle,
} from "#console/components/ui/dialog";
import { personLabel } from "#console/utils/naming";

/**
 * A modal showing one entity's full audit trail — the tamper-evident, hash-linked
 * DAG of every event in its life: each recognition (pattern/model), fusion,
 * resolution/contest, calibration, refinement, annotation, the reviewer's manual
 * overrides, the selection for redaction, and the redaction itself. Opened from
 * the audit review when a reviewer wants the detail behind a finding. Open when
 * `entity` is non-null; the trail is fetched when it opens.
 */
const props = defineProps<{
	/** The detection the entity belongs to. */
	detectionId: string | null;
	/** The entity whose trail to show, or null when the modal is closed. */
	entity: StudioEntityView | null;
}>();

const emit = defineEmits<{ close: [] }>();

const { t, te, locale } = useI18n();
const { labelName } = useLabels();
const { members } = useMembers();

const open = computed(() => !!props.entity);
function onOpenChange(next: boolean) {
	if (!next) emit("close");
}

// The trail lives on the detection, so a reviewer's added entity has none to
// fetch.
const {
	entity: stored,
	isLoading: trailLoading,
	error: trailError,
} = useDetectionEntity(
	() => props.detectionId,
	() => (props.entity && !props.entity.added ? props.entity.id : null),
);

// Events oldest-first (birth → redaction), so the trail reads top-to-bottom in
// the order things happened. The trail is already ordered, but sort by timestamp
// defensively.
const events = computed(() => {
	const list = stored.value?.entity.audit ?? [];
	return [...list].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
});

const confidencePct = useConfidenceFormat();

// The dialog title: the finding's value. Text/tabular carry it directly; audio
// and image have no text value, so name them by their span/region — otherwise the
// dialog would have a blank title (and no accessible name).
const title = computed(() => {
	const e = props.entity;
	if (!e) return "";
	if (e.text) return e.text;
	if (e.modality === "audio") {
		return t("studio.audit.timeSpan", {
			start: formatTimecode(e.span.start),
			end: formatTimecode(e.span.end),
		});
	}
	if (e.modality === "image") return t("studio.audit.imageRegion");
	return labelName(e.label);
});

// Per-event kind: an icon + a human label + a one-line detail. The four
// modalities share this event shape, so this reads the common surface.
const KIND_ICON: Record<string, Component> = {
	pattern: ScanText,
	model: Brain,
	fused: Layers,
	resolved: Swords,
	contested: Flag,
	calibrated: SlidersHorizontal,
	dropped: CircleSlash,
	refined: Wand2,
	annotated: Languages,
	flagged: TriangleAlert,
	included: CirclePlus,
	manual: Pencil,
	selected: ListChecks,
	redacted: EyeOff,
};
function kindIcon(kind: string): Component {
	return KIND_ICON[kind] ?? Circle;
}
// Translate a key, falling back to the raw value when it has no translation.
function tOr(key: string, fallback: string): string {
	return te(key) ? t(key) : fallback;
}
function kindLabel(kind: string): string {
	return tOr(`studio.audit.trail.kind.${kind}`, kind);
}

// A one-line detail for an event, by kind — the salient fact (pattern rule, model,
// competing label, operator, the reviewer's action). The audit detail is a broad
// tagged union, read narrowly and guarded per kind; take it loosely typed.
function eventDetail(kind: string, detail: any): string {
	switch (kind) {
		case "pattern":
			return detail?.rule?.name ?? "";
		case "model":
			return componentName(detail?.model);
		case "fused":
			return componentName(detail?.strategy);
		case "resolved":
		case "contested":
			if (!detail?.competing_label) return "";
			// No competing score is shown as just the label, never as "0%".
			return detail.competing_confidence == null
				? t("studio.audit.trail.competingLabel", {
						label: labelName(detail.competing_label),
					})
				: t("studio.audit.trail.competing", {
						label: labelName(detail.competing_label),
						confidence: confidencePct(detail.competing_confidence),
					});
		case "calibrated":
			return detail?.factor != null ? `×${detail.factor}` : "";
		case "refined":
			return detail?.keyword ?? "";
		case "annotated":
			return detail?.language ?? "";
		case "flagged":
			return detail?.content
				? tOr(`studio.audit.trail.content.${detail.content}`, detail.content)
				: "";
		case "included":
			return detail?.label ? labelName(detail.label) : "";
		case "selected": {
			const cited =
				detail?.attribution?.kind === "cited"
					? `${detail.attribution.authority} ${detail.attribution.citation}`
					: detail?.attribution?.kind === "freeform"
						? detail.attribution.name
						: "";
			return [componentName(detail?.operator), cited]
				.filter(Boolean)
				.join(" · ");
		}
		case "manual":
			return detail?.intent
				? tOr(`studio.audit.trail.intent.${detail.intent}`, detail.intent)
				: "";
		default:
			return "";
	}
}

/** A component's `name version`, or "" when absent. */
function componentName(c?: { name?: string; version?: string }): string {
	return c ? [c.name, c.version].filter(Boolean).join(" ") : "";
}

// Who produced an event: the component that recognized, resolved, or flagged it,
// or the reviewer behind a manual edit or inclusion. "" when the kind names none
// (a redaction points at its selection instead).
function eventActor(detail: any): string {
	const component =
		detail?.recognizer ??
		detail?.resolved_by ??
		detail?.flagged_by ??
		(typeof detail?.by === "object" ? detail.by : undefined);
	if (component) return component.name ?? "";
	return typeof detail?.by === "string" ? reviewerName(detail.by) : "";
}

// A reviewer reference as a person's name when it matches a workspace member (by
// account id or username); otherwise the reference as given, e.g. offline or
// for a member who has since left.
function reviewerName(ref: string): string {
	const member = members.value?.find((m) => m.id === ref || m.username === ref);
	return member ? personLabel(member) : ref;
}

// Each event's time: short on the row ("3 Dec, 21:20"), in full on hover.
const shortFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, {
			day: "numeric",
			month: "short",
			hour: "2-digit",
			minute: "2-digit",
		}),
);
function eventTime(ts: string): string {
	const d = new Date(ts);
	return Number.isNaN(d.getTime()) ? ts : d.toLocaleString(locale.value);
}
function eventTimeShort(ts: string): string {
	const d = new Date(ts);
	return Number.isNaN(d.getTime()) ? ts : shortFormat.value.format(d);
}

// The finding's confidence, shown once in the header; a row repeats its own
// only where it differs.
const headerConfidence = computed(() =>
	props.entity?.confidence == null
		? ""
		: confidencePct(props.entity.confidence),
);
</script>

<template>
  <Dialog :open="open" @update:open="onOpenChange">
    <DialogScrollContent class="max-w-lg gap-0 p-5">
      <!-- Header: the label and confidence, then the value in a quiet mono box
           that wraps any length and scrolls past a few lines. The "kept" badge
           is the current review decision. -->
      <DialogHeader class="min-w-0 gap-2.5 text-left">
        <div class="flex items-center gap-2 pr-8 text-[13px]">
          <span class="text-muted-foreground">
            {{ entity ? labelName(entity.label) : "" }}
          </span>
          <template v-if="headerConfidence">
            <span class="text-muted-foreground/50" aria-hidden="true">·</span>
            <span class="tabular-nums text-muted-foreground">{{ headerConfidence }}</span>
          </template>
          <span
            v-if="entity?.suppressed"
            class="rounded-full border border-border/60 bg-muted/40 px-2 text-[11px] text-muted-foreground"
          >
            {{ t("studio.audit.trail.kept") }}
          </span>
        </div>
        <DialogTitle
          v-if="entity"
          class="max-h-32 min-w-0 overflow-y-auto rounded-md border border-border/60 bg-muted/40 px-3 py-2 font-mono text-[13px] leading-relaxed font-normal break-all whitespace-pre-wrap text-foreground"
        >
          {{ title }}
        </DialogTitle>
      </DialogHeader>

      <h3 class="mt-5 mb-1 text-xs text-muted-foreground">
        {{ t("studio.audit.trail.title") }}
      </h3>

      <!-- The trail, oldest first: one line per event, a thin line linking
           their icons. -->
      <ol v-if="events.length" class="relative">
        <li
          v-for="(event, i) in events"
          :key="event.hash ?? i"
          class="relative flex gap-2.5 py-1.5 text-[13px]"
        >
          <span
            v-if="i < events.length - 1"
            class="absolute top-6 -bottom-1.5 left-[7.5px] w-px bg-border"
            aria-hidden="true"
          />
          <span class="relative mt-0.5 flex size-4 shrink-0 items-center justify-center bg-background text-muted-foreground">
            <component :is="kindIcon(event.kind.kind)" :size="14" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="flex min-w-0 items-baseline gap-1.5">
              <span class="shrink-0 font-medium text-foreground">{{ kindLabel(event.kind.kind) }}</span>
              <span
                v-if="eventDetail(event.kind.kind, event.kind.detail)"
                class="min-w-0 truncate text-muted-foreground"
                :title="eventDetail(event.kind.kind, event.kind.detail)"
              >
                {{ eventDetail(event.kind.kind, event.kind.detail) }}
              </span>
            </p>
            <p
              v-if="eventActor(event.kind.detail)"
              class="mt-0.5 text-xs text-muted-foreground/70"
            >
              {{ eventActor(event.kind.detail) }}
            </p>
          </div>
          <span
            v-if="confidencePct(event.confidence) !== headerConfidence"
            class="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {{ confidencePct(event.confidence) }}
          </span>
          <time
            :datetime="event.timestamp"
            :title="eventTime(event.timestamp)"
            class="shrink-0 text-xs whitespace-nowrap text-muted-foreground"
          >
            {{ eventTimeShort(event.timestamp) }}
          </time>
        </li>
      </ol>

      <p v-else class="py-4 text-center text-[13px] text-muted-foreground">
        {{
          trailLoading
            ? t("studio.audit.trail.loading")
            : trailError
              ? t("studio.audit.trail.loadFailed")
              : t("studio.audit.trail.empty")
        }}
      </p>
    </DialogScrollContent>
  </Dialog>
</template>
