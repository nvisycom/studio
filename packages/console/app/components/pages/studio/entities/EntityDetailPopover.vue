<script setup lang="ts">
import { Eye, EyeOff } from "@lucide/vue";
import type { TextEntityView } from "#console/composables/studio/useTextEntities";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "#console/components/ui/popover";

/**
 * A small detail card shown below the focused entity chip: its label,
 * confidence, and how it was found. Anchored to the chip element (`reference`)
 * so it floats just beneath the highlight.
 *
 * One instance per view, driven by the shared active entity — not one popover
 * per chip.
 */
const props = defineProps<{
	entity: TextEntityView | null;
	/**
	 * The floating anchor for the focused chip. A virtual element (an object with
	 * `getBoundingClientRect`) rather than a captured node, so it survives the
	 * views recreating their chips on re-highlight — see the dispatcher.
	 */
	reference: { getBoundingClientRect(): DOMRect } | null;
	/**
	 * Portal target for the card — the element that scrolls the chip. Teleporting
	 * the card there (instead of `<body>`) makes it a scroll sibling of the chip,
	 * so it moves natively with the content (no reposition lag) and is clipped by
	 * the pane's rounded inset instead of floating over its edge. It's also the
	 * card's collision boundary, so a chip near the pane's edge shifts or flips
	 * the card inward rather than letting the pane cut it off.
	 */
	to?: HTMLElement | null;
}>();

const emit = defineEmits<{
	/** The popover asks to close (outside click / Escape); the parent clears the
	 * active entity, which also drops the highlight ring. */
	close: [];
	/** Keep/redact toggle for this entity (suppress it from the redaction). */
	"toggle-suppress": [id: string];
}>();

const { t } = useI18n();
const { labelName } = useLabels();

const open = computed(() => !!props.entity && !!props.reference);

// Keep (suppress) is offered for detected entities only — an entity the reviewer
// added lives in a separate list and is removed from its own panel section, not
// suppressed here.
const canSuppress = computed(() => !!props.entity && !props.entity.added);

function onOpenChange(next: boolean) {
	if (!next) emit("close");
}

// Clicking another entity's chip, or a control that moves the focus (the
// findings list, marked `data-entity-controls`), is an "outside" interaction
// for this popover, so it would close and clear the focus before the click
// lands, which then acts on no focused entity (a list's previous/next starts
// over from the first). When the interaction lands on either, keep this popover
// open; the focus change then re-points it (via the virtual anchor) to the new
// chip. A chip is marked either with `data-entity` (code/CSV/PDF) or a
// `docx-eid-*` class (DOCX decoration run).
function onInteractOutside(event: {
	target: EventTarget | null;
	preventDefault: () => void;
}) {
	if (
		(event.target as HTMLElement | null)?.closest?.(
			'[data-entity], [class*="docx-eid-"], [data-entity-controls]',
		)
	) {
		event.preventDefault();
	}
}
const formatConfidence = useConfidenceFormat();
const confidencePct = computed(() =>
	props.entity ? formatConfidence(props.entity.confidence) : "",
);

// "Detected by": the raw recognizer source. The pattern/model kind + name is
// surfaced separately by detectorRow, so this row shows the source itself.
const detectedBy = computed(() => props.entity?.source ?? "");

// The named pattern/model on its own row, labeled by kind, when present.
const detectorRow = computed(() => {
	const e = props.entity;
	if (!e?.detector || !e.detectorKind) return null;
	return {
		label:
			e.detectorKind === "pattern"
				? t("studio.audit.detail.pattern")
				: t("studio.audit.detail.model"),
		name: e.detector,
	};
});
</script>

<template>
  <Popover :open="open" @update:open="onOpenChange">
    <PopoverAnchor :reference="reference ?? undefined" />
    <!-- The card is teleported into the element that scrolls the chip (`to`), so it
         scrolls natively with the chip and is clipped by the pane's rounded inset.
         `position-strategy="absolute"` positions it in that container's coordinate
         space (not viewport-fixed), which is what lets it ride the scroll instead
         of being re-placed every frame. `update-position-strategy="always"` still
         re-measures the virtual anchor (no DOM ancestry) each frame so it re-pins
         after a chip rebuild. The container is also the collision boundary
         (the default is the viewport, which reaches past the pane), so the card
         shifts or flips to stay inside it. `z-[5]` keeps it under the sticky
         header (z-10). -->
    <PopoverContent
      side="bottom"
      align="start"
      :side-offset="6"
      :to="to ?? undefined"
      :collision-boundary="to"
      :collision-padding="8"
      position-strategy="absolute"
      update-position-strategy="always"
      class="w-64 p-0 z-[5]"
      @open-auto-focus.prevent
      @interact-outside="onInteractOutside"
    >
      <div v-if="entity" class="p-3">
        <div class="flex items-center gap-2">
          <!-- Keep/redact toggle for a detected entity, leading the title. -->
          <button
            v-if="canSuppress"
            type="button"
            class="-ml-1 shrink-0 rounded p-1 hover:bg-muted-foreground/10"
            :class="entity.suppressed ? 'text-muted-foreground' : 'text-foreground/70'"
            :aria-label="
              entity.suppressed
                ? t('studio.audit.redactThis')
                : t('studio.audit.keep')
            "
            :title="
              entity.suppressed
                ? t('studio.audit.redactThis')
                : t('studio.audit.keep')
            "
            @click="emit('toggle-suppress', entity.id)"
          >
            <Eye v-if="entity.suppressed" :size="15" />
            <EyeOff v-else :size="15" />
          </button>
          <p class="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
            {{ labelName(entity.label) }}
          </p>
        </div>
        <dl class="mt-2 space-y-1.5 text-xs">
          <div class="flex justify-between gap-3">
            <dt class="shrink-0 text-muted-foreground">
              {{ t("studio.audit.detail.confidence") }}
            </dt>
            <dd class="font-medium tabular-nums text-foreground">
              {{ confidencePct }}
            </dd>
          </div>
          <div v-if="detectedBy" class="flex justify-between gap-3">
            <dt class="shrink-0 text-muted-foreground">
              {{ t("studio.audit.detail.source") }}
            </dt>
            <dd class="truncate font-mono font-medium text-foreground">
              {{ detectedBy }}
            </dd>
          </div>
          <div v-if="detectorRow" class="flex justify-between gap-3">
            <dt class="shrink-0 text-muted-foreground">{{ detectorRow.label }}</dt>
            <dd class="truncate font-mono font-medium text-foreground">
              {{ detectorRow.name }}
            </dd>
          </div>
          <div v-if="entity.language" class="flex justify-between gap-3">
            <dt class="shrink-0 text-muted-foreground">
              {{ t("studio.audit.detail.language") }}
            </dt>
            <dd class="font-medium uppercase text-foreground">
              {{ entity.language }}
            </dd>
          </div>
        </dl>
      </div>
    </PopoverContent>
  </Popover>
</template>
