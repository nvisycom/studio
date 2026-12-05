<script setup lang="ts">
import type { WorkspaceDetectionSummary } from "@nvisy/sdk/datatypes";
import { Check, ChevronDown, ScanSearch } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#console/components/ui/dropdown-menu";
import { formatRelativeTime } from "#console/utils/date";

/**
 * The studio header's detection pill: which detection is shown, and a menu to
 * switch to any other detection this file has. Shown only when the file has
 * detections. A
 * detection is named by the authored policies it ran under, and told apart by
 * when it ran. A derived policy's name is a content hash, so a detection that
 * ran under labels alone keeps the generic name.
 */
const { t } = useI18n();

const props = defineProps<{
	detections: WorkspaceDetectionSummary[];
	selectedDetectionId: string | null;
}>();

const emit = defineEmits<{ select: [id: string] }>();

const selected = computed(() =>
	props.detections.find((d) => d.id === props.selectedDetectionId),
);

function detectionName(detection: WorkspaceDetectionSummary): string {
	const names = detection.policies
		.filter((policy) => policy.kind === "authored")
		.map((policy) => policy.displayName);
	return names.length ? names.join(", ") : t("studio.detections.item");
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button
        variant="outline"
        size="sm"
        class="h-[1.625rem] max-w-72 justify-start gap-1.5 px-2 text-xs font-normal"
      >
        <ScanSearch :size="13" class="shrink-0 text-muted-foreground" />
        <span class="min-w-0 truncate text-left">
          {{ selected ? detectionName(selected) : t("studio.detections.none") }}
        </span>
        <span
          v-if="selected"
          class="shrink-0 text-xs text-muted-foreground"
        >
          {{ formatRelativeTime(selected.startedAt, t) }}
        </span>
        <ChevronDown :size="12" class="shrink-0 text-muted-foreground" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="start"
      class="w-(--reka-dropdown-menu-trigger-width) min-w-64"
    >
      <DropdownMenuItem
        v-for="d in detections"
        :key="d.id"
        class="gap-2"
        @select="emit('select', d.id)"
      >
        <Check
          :size="14"
          class="shrink-0"
          :class="d.id === selectedDetectionId ? 'opacity-100' : 'opacity-0'"
        />
        <ScanSearch :size="14" class="shrink-0 text-muted-foreground" />
        <span class="min-w-0 flex-1 truncate">
          {{ detectionName(d) }}
        </span>
        <span class="shrink-0 text-xs text-muted-foreground">
          {{ formatRelativeTime(d.startedAt, t) }}
        </span>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
