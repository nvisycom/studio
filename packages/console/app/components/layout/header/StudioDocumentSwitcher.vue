<script setup lang="ts">
import { Check, ChevronDown, Loader2, X } from "@lucide/vue";
import type { OpenDocument } from "#console/composables/studio/useStudioDocuments";
import HeaderBreadcrumb from "./HeaderBreadcrumb.vue";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#console/components/ui/dropdown-menu";

/**
 * The studio's breadcrumb: Studio, then the open document as a menu of every
 * document open in the studio: pick one to switch to it, or close the current
 * one, the others, or all. Closing
 * the last one returns to the documents list, since the studio has nothing to
 * show without one. A document still loading (a restored session) reads as
 * loading until its name arrives.
 */
const { t } = useI18n();
const router = useRouter();
const { wLink } = useWorkspaceLink();
const {
	openFiles,
	activeFile,
	activeFileId,
	closeFile,
	closeOtherFiles,
	closeAllFiles,
	setActiveFile,
} = useStudioDocuments();

function nameOf(file: OpenDocument): string {
	return file.displayName || t("studio.tabs.loading");
}
function iconOf(file: OpenDocument) {
	return file.isLoading ? Loader2 : getFileIconForExtension(file.fileExtension);
}

function leaveIfEmpty() {
	if (openFiles.value.length === 0) router.push(wLink("/documents"));
}
function close(fileId: string) {
	closeFile(fileId);
	leaveIfEmpty();
}
function closeAll() {
	closeAllFiles();
	leaveIfEmpty();
}
</script>

<template>
  <HeaderBreadcrumb
    :label="t('header.category.studio')"
    :steps="[{ label: t('header.category.studio') }]"
  >
    <template v-if="activeFile" #last>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            class="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-foreground hover:bg-muted/60 data-[state=open]:bg-muted/60"
          >
            <component
              :is="iconOf(activeFile)"
              :size="14"
              class="shrink-0 text-muted-foreground"
              :class="{ 'animate-spin': activeFile.isLoading }"
            />
            <span class="truncate">{{ nameOf(activeFile) }}</span>
            <span
              v-if="openFiles.length > 1"
              class="shrink-0 text-xs tabular-nums text-muted-foreground"
            >
              {{ t("studio.tabs.openCount", { n: openFiles.length }) }}
            </span>
            <ChevronDown :size="13" class="shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-72">
          <DropdownMenuItem
            v-for="file in openFiles"
            :key="file.fileId"
            class="gap-2"
            @select="setActiveFile(file.fileId)"
          >
            <Check
              :size="14"
              class="shrink-0"
              :class="file.fileId === activeFileId ? 'opacity-100' : 'opacity-0'"
            />
            <component
              :is="iconOf(file)"
              :size="14"
              class="shrink-0 text-muted-foreground"
              :class="{ 'animate-spin': file.isLoading }"
            />
            <span class="min-w-0 flex-1 truncate">{{ nameOf(file) }}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem v-if="activeFileId" class="gap-2" @select="close(activeFileId)">
            <X :size="14" class="shrink-0 text-muted-foreground" />
            <span class="min-w-0 truncate">
              {{ t("studio.tabs.closeNamed", { name: nameOf(activeFile) }) }}
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem
            :disabled="openFiles.length <= 1"
            @select="activeFileId && closeOtherFiles(activeFileId)"
          >
            {{ t("studio.tabs.closeOthers") }}
          </DropdownMenuItem>
          <DropdownMenuItem @select="closeAll">
            {{ t("studio.tabs.closeAll") }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>
  </HeaderBreadcrumb>
</template>
