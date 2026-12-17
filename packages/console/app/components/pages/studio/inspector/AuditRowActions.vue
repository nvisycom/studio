<script setup lang="ts">
import { CornerUpRight, Info } from "@lucide/vue";
import AuditOccurrenceStepper from "./AuditOccurrenceStepper.vue";
import { nextOccurrence } from "#console/composables/studio/useAuditList";
import type { StudioEntityView } from "#console/composables/studio/useStudioEntities";

/**
 * A row's actions in the audit list, for the findings it stands for. A single
 * finding has its trail and a reveal, shown while the row is hovered; several
 * step through those that can be revealed, shown on hover and kept while one of
 * them is focused, with which. A repeated value's trails are on its
 * occurrences.
 */
const props = defineProps<{
	items: StudioEntityView[];
	activeEntityId?: string | null;
	/** The row's hover group, which shows the actions on hover. */
	hover: "row" | "occ";
}>();
const emit = defineEmits<{
	/** Open a finding's trail. */
	details: [entity: StudioEntityView];
	/** Focus a finding in the preview. */
	focus: [id: string];
}>();
const { t } = useI18n();

// Spelled out so the stylesheet keeps both hover groups' classes.
const HOVER_CLASS = {
	row: "opacity-0 focus-within:opacity-100 group-hover/row:opacity-100",
	occ: "opacity-0 focus-within:opacity-100 group-hover/occ:opacity-100",
} as const;

const single = computed(() =>
	props.items.length === 1 ? props.items[0] : undefined,
);
const revealable = computed(() =>
	props.items.filter((e) => e.reveal === "mark"),
);
/** The focused finding's place among those that can be revealed (1-based). */
const position = computed(() => {
	const index = revealable.value.findIndex(
		(e) => e.id === props.activeEntityId,
	);
	return index < 0 ? undefined : index + 1;
});

function step(direction: 1 | -1) {
	const id = nextOccurrence(props.items, props.activeEntityId, direction);
	if (id) emit("focus", id);
}
</script>

<template>
  <div v-if="single" class="flex shrink-0 items-center" :class="HOVER_CLASS[hover]">
    <button
      type="button"
      class="rounded p-1 text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
      :title="t('studio.audit.viewDetails')"
      :aria-label="t('studio.audit.viewDetails')"
      @click.stop="emit('details', single)"
    >
      <Info :size="13" />
    </button>
    <button
      v-if="single.reveal === 'mark'"
      type="button"
      class="rounded p-1 text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground"
      :title="t('studio.audit.revealInDocument')"
      :aria-label="t('studio.audit.revealInDocument')"
      @click.stop="step(1)"
    >
      <CornerUpRight :size="13" />
    </button>
  </div>
  <AuditOccurrenceStepper
    v-else-if="revealable.length > 1"
    :class="position ? '' : HOVER_CLASS[hover]"
    :position="position"
    :count="revealable.length"
    @previous="step(-1)"
    @next="step(1)"
  />
</template>
