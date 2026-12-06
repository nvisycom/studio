<script setup lang="ts">
import type { WorkspaceConnection } from "@nvisy/sdk/datatypes";
import { Check, Loader2, TriangleAlert } from "@lucide/vue";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#console/components/ui/dialog";
import { Button } from "#console/components/ui/button";
import ConnectionOption from "./ConnectionOption.vue";
import NoFileServiceState from "./NoFileServiceState.vue";

const { t } = useI18n();

const props = withDefaults(
	defineProps<{
		open?: boolean;
		/** Workspace file ids to export (drives the count in the header). */
		fileIds: string[];
		/**
		 * How many of the files being exported are originals, i.e. not redacted.
		 * Sending these to an external service leaks their raw contents, so the
		 * dialog warns before export.
		 */
		unredactedCount?: number;
		/** The workspace's connections; only file services can receive an export. */
		connections: WorkspaceConnection[];
		isLoading?: boolean;
	}>(),
	{ open: false, isLoading: false, unredactedCount: 0 },
);

const emit = defineEmits<{
	(e: "update:open", value: boolean): void;
	(e: "export", connectionId: string): void;
}>();

// Only file-service connections can receive an export; object stores and LLMs
// can't. Inactive connections are excluded - a paused connection won't sync.
const targets = computed(() =>
	props.connections.filter(
		(c) => c.connectionType === "file_service" && c.isActive,
	),
);

// While open with nothing picked, the first target is picked once there is one;
// after that only a click changes the pick, so a target that goes away
// (removed, paused) leaves nothing picked rather than sending the export
// somewhere else. Closing forgets the pick.
const picked = ref<string | null>(null);
watchEffect(() => {
	if (props.open && picked.value === null && targets.value[0])
		picked.value = targets.value[0].id;
});
watch(
	() => props.open,
	(isOpen) => {
		if (!isOpen) picked.value = null;
	},
);
const selectedId = computed(() =>
	targets.value.some((c) => c.id === picked.value) ? picked.value : null,
);

function handleOpenChange(open: boolean) {
	emit("update:open", open);
}

function submit() {
	if (selectedId.value) emit("export", selectedId.value);
}
</script>

<template>
  <Dialog :open="open" @update:open="handleOpenChange">
    <DialogContent class="max-w-md gap-0 p-0">
      <DialogHeader class="p-5" :class="targets.length > 0 && 'border-b border-border/60'">
        <DialogTitle>
          {{ t("connections.dialogs.export.title") }}
        </DialogTitle>
        <DialogDescription>
          {{ t("connections.dialogs.export.description", { count: fileIds.length }) }}
        </DialogDescription>
      </DialogHeader>

      <!-- No file-service connection to export to: the way to connect one. -->
      <NoFileServiceState
        v-if="targets.length === 0"
        :title="t('connections.dialogs.export.emptyTitle')"
        :description="t('connections.dialogs.export.emptyDescription')"
        @leave="emit('update:open', false)"
      />

      <!-- Pick the destination connection. -->
      <div v-else class="max-h-[50vh] space-y-0.5 overflow-y-auto p-2">
        <ConnectionOption
          v-for="c in targets"
          :key="c.id"
          :connection="c"
          :selected="selectedId === c.id"
          :aria-pressed="selectedId === c.id"
          @click="picked = c.id"
        >
          <Check
            v-if="selectedId === c.id"
            :size="14"
            class="shrink-0 text-foreground"
          />
        </ConnectionOption>
      </div>

      <!-- Warn when exporting originals: their raw contents leave the workspace
           un-redacted. Only shown when there's somewhere to export to. -->
      <div
        v-if="unredactedCount > 0 && targets.length > 0"
        class="mx-4 mb-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2"
      >
        <TriangleAlert
          :size="15"
          class="mt-px shrink-0 text-amber-600 dark:text-amber-500"
        />
        <p class="text-xs text-foreground">
          {{ t("connections.dialogs.export.unredactedWarning", { count: unredactedCount }) }}
        </p>
      </div>

      <DialogFooter
        v-if="targets.length > 0"
        class="border-t border-border/60 px-5 py-3"
      >
        <Button variant="ghost" size="sm" @click="emit('update:open', false)">
          {{ t("common.cancel") }}
        </Button>
        <Button size="sm" :disabled="!selectedId || isLoading" @click="submit">
          <Loader2 v-if="isLoading" :size="14" class="animate-spin" />
          {{ t("connections.dialogs.export.submit", { count: fileIds.length }) }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
