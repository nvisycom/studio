<script setup lang="ts">
import { ref, computed } from "vue";
import { useResizeObserver } from "@vueuse/core";
import { useVirtualizer } from "@tanstack/vue-virtual";
import type {
	WorkspaceDocument as NvisyDocument,
	WorkspaceDocumentSummary,
} from "@nvisy/sdk/datatypes";
import type { Selection } from "#console/composables/useSelection";
import { Checkbox } from "#console/components/ui/checkbox";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
} from "#console/components/ui/context-menu";
import RowActionItems from "#console/components/pages/RowActionItems.vue";

interface Props {
	documents: WorkspaceDocumentSummary[];
	selection: Selection;
}

interface Emits {
	(e: "view", documentId: string): void;
	(e: "edit", document: NvisyDocument): void;
	(e: "download", document: NvisyDocument): void;
	(e: "download-redacted", document: NvisyDocument): void;
	(e: "delete", document: NvisyDocument): void;
	(e: "export", document: NvisyDocument): void;
	(e: "assign", document: NvisyDocument): void;
	(e: "bulk-open"): void;
	(e: "bulk-download"): void;
	(e: "bulk-export"): void;
	(e: "bulk-delete"): void;
	(e: "load-more"): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const selectedDocuments = computed(() => props.selection.selected.value);

// Shared with the table view so the action menu is defined once.
const { documentActions } = useDocumentActions(props.selection, {
	view: (id) => emit("view", id),
	edit: (f) => emit("edit", f),
	download: (f) => emit("download", f),
	downloadRedacted: (f) => emit("download-redacted", f),
	delete: (f) => emit("delete", f),
	exportDocument: (f) => emit("export", f),
	assign: (f) => emit("assign", f),
	bulkOpen: () => emit("bulk-open"),
	bulkDownload: () => emit("bulk-download"),
	bulkExport: () => emit("bulk-export"),
	bulkDelete: () => emit("bulk-delete"),
});

// ── Responsive grid virtualization ─────────────────────────────────────────
// Cards flow in a grid; we virtualize whole ROWS. Columns-per-row track the
// container width against the same breakpoints the CSS grid used.
const MIN_CARD = 150; // px; matches ~6 cols at xl
const ROW_HEIGHT = 148; // card + gap
const GAP = 16;

const containerRef = ref<HTMLDivElement | null>(null);
const containerWidth = ref(0);
useResizeObserver(containerRef, ([entry]) => {
	if (entry) containerWidth.value = entry.contentRect.width;
});

const columnsPerRow = computed(() => {
	const w = containerWidth.value - GAP * 2; // account for padding
	if (w <= 0) return 2;
	return Math.max(2, Math.min(6, Math.floor((w + GAP) / (MIN_CARD + GAP))));
});

const rows = computed<WorkspaceDocumentSummary[][]>(() => {
	const cols = columnsPerRow.value;
	const out: WorkspaceDocumentSummary[][] = [];
	for (let i = 0; i < props.documents.length; i += cols) {
		out.push(props.documents.slice(i, i + cols));
	}
	return out;
});

const rowVirtualizer = useVirtualizer(
	computed(() => ({
		count: rows.value.length,
		getScrollElement: () => containerRef.value,
		estimateSize: () => ROW_HEIGHT,
		overscan: 3,
	})),
);

const virtualRows = computed(() => rowVirtualizer.value.getVirtualItems());
const totalHeight = computed(() => rowVirtualizer.value.getTotalSize());

function onScroll(event: Event) {
	const el = event.target as HTMLElement;
	if (el.scrollHeight <= el.clientHeight) return;
	if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) emit("load-more");
}
</script>

<template>
  <div
    ref="containerRef"
    class="min-h-0 flex-1 overflow-auto"
    @scroll="onScroll"
  >
    <div class="relative w-full" :style="{ height: `${totalHeight}px` }">
      <div
        v-for="virtualRow in virtualRows"
        :key="String(virtualRow.key)"
        class="absolute left-0 grid w-full gap-4"
        :style="{
          top: `${virtualRow.start}px`,
          gridTemplateColumns: `repeat(${columnsPerRow}, minmax(0, 1fr))`,
        }"
      >
        <ContextMenu
          v-for="file in rows[virtualRow.index]"
          :key="file.id"
          v-slot="{ open }"
        >
          <ContextMenuTrigger as-child>
            <div
              class="group relative flex cursor-pointer flex-col items-center rounded-lg border border-transparent p-4 transition-colors hover:border-border hover:bg-muted/50"
              :class="{
                'bg-muted/50': selectedDocuments.has(file.id),
                'border-border bg-muted': open,
              }"
              @click="selection.toggle(file.id)"
              @dblclick="emit('view', file.id)"
            >
              <div
                class="absolute left-2 top-2 opacity-0 transition-opacity group-hover:opacity-100"
                :class="{ 'opacity-100': selectedDocuments.has(file.id) }"
                @click.stop
                @dblclick.stop
              >
                <Checkbox
                  :model-value="selectedDocuments.has(file.id)"
                  @update:model-value="selection.toggle(file.id)"
                />
              </div>

              <div
                class="mb-3 flex size-16 items-center justify-center rounded-lg bg-muted"
              >
                <component
                  :is="getFileIconForExtension(file.extension)"
                  :size="32"
                  class="text-muted-foreground"
                />
              </div>

              <p
                class="line-clamp-2 w-full text-center text-sm text-foreground"
                :title="file.displayName"
              >
                {{ file.displayName }}
              </p>
              <p class="mt-1 text-xs text-muted-foreground">
                {{ formatFileSize(file.size) }}
              </p>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <RowActionItems :actions="documentActions(file)" variant="context" />
          </ContextMenuContent>
        </ContextMenu>
      </div>
    </div>
  </div>
</template>
