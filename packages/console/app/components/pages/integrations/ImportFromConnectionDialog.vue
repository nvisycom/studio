<script setup lang="ts">
import type { WorkspaceConnection } from "@nvisy/sdk/datatypes";
import { ChevronRight } from "@lucide/vue";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#console/components/ui/dialog";
import ConnectionOption from "./ConnectionOption.vue";
import NoFileServiceState from "./NoFileServiceState.vue";

const { t } = useI18n();

const props = withDefaults(
	defineProps<{
		open?: boolean;
		/** The workspace's connections; only importable file services are listed. */
		connections: WorkspaceConnection[];
	}>(),
	{ open: false },
);

const emit = defineEmits<{
	(e: "update:open", value: boolean): void;
	(e: "import", connection: WorkspaceConnection): void;
}>();

// The Dropbox picker only works where the app key is configured; gate its row.
const dropboxAppKey = useRuntimeConfig().public.dropboxAppKey as string;

// Only connections that can be imported from right now — the shared eligibility
// rule (active file service with an available picker) the table action uses too.
const sources = computed(() =>
	props.connections.filter((c) => isImportableConnection(c, { dropboxAppKey })),
);

// Picking a source launches its picker immediately (this click is the user
// gesture the popup needs), so close the dialog and hand the connection up.
function pick(connection: WorkspaceConnection) {
	emit("update:open", false);
	emit("import", connection);
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="max-w-sm gap-0 p-0">
      <DialogHeader class="space-y-1 p-5">
        <DialogTitle>
          {{ t("connections.dialogs.import.title") }}
        </DialogTitle>
        <DialogDescription>
          {{ t("connections.dialogs.import.description") }}
        </DialogDescription>
      </DialogHeader>

      <!-- No importable connection: the way to connect one. -->
      <NoFileServiceState
        v-if="sources.length === 0"
        :title="t('connections.dialogs.import.emptyTitle')"
        :description="t('connections.dialogs.import.emptyDescription')"
        @leave="emit('update:open', false)"
      />

      <!-- Pick the source connection. Selecting one launches its picker; the
           chevron says the click goes somewhere. -->
      <div
        v-else
        class="max-h-[50vh] space-y-0.5 overflow-y-auto border-t border-border/60 p-2"
      >
        <ConnectionOption
          v-for="c in sources"
          :key="c.id"
          :connection="c"
          @click="pick(c)"
        >
          <ChevronRight
            :size="14"
            class="shrink-0 text-muted-foreground/60 group-hover:text-muted-foreground"
          />
        </ConnectionOption>
      </div>
    </DialogContent>
  </Dialog>
</template>
