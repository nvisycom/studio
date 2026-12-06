<script setup lang="ts">
import { ArrowDownToLine, FileType, Upload } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	FilterChoices,
	TableSearch,
	TableToolbar,
} from "#console/components/ui/virtual-table";
import HeaderTabs from "./HeaderTabs.vue";
import {
	DOCUMENTS_TABS,
	tabStages,
} from "#console/composables/documents/useDocumentsView";

/**
 * The Documents page's header controls: its views (each with its count), then
 * search, the format filter, import and upload. It reads the shared
 * `useDocumentsView` state, so the header and the page body stay in sync.
 */
const { t } = useI18n();

const {
	searchQuery,
	selectedFormats,
	tab,
	filterQuery,
	formatOptions,
	openUpload,
	openImport,
} = useDocumentsView();
const { currentWorkspaceIsLocal } = useWorkspaces();

// Each tab with how many documents it holds under the current filters.
const { countOf } = useDocumentStageCounts(filterQuery);
const tabs = computed(() =>
	DOCUMENTS_TABS.map((key) => ({
		value: key,
		label: t(`documents.tabs.${key}`),
		count: countOf(tabStages(key)) ?? undefined,
	})),
);
</script>

<template>
  <!-- The page's views on the left (its title is the header's category);
       search, the format filter, and import and upload on the right. The bar
       is a container, so the action labels drop to icons when it narrows. -->
  <div class="@container flex w-full min-w-0 items-center gap-2">
    <!-- Stages are the server's; a local workspace's documents have none. -->
    <HeaderTabs
      v-if="!currentWorkspaceIsLocal"
      v-model="tab"
      :label="t('documents.tabs.label')"
      :tabs="tabs"
    />

    <TableToolbar
      in-header
      class="ml-auto"
      :active-filters="selectedFormats.length"
      @reset="selectedFormats = []"
    >
      <template #search>
        <TableSearch
          v-model="searchQuery"
          :placeholder="t('documents.filters.search')"
        />
      </template>
      <template #filters>
        <FilterChoices
          v-model="selectedFormats"
          :options="formatOptions"
          :label="t('documents.filters.format')"
          :icon="FileType"
          :search-placeholder="t('documents.filters.formatSearch')"
          :empty-text="t('documents.filters.noFormats')"
          item-class="font-mono text-xs"
        />
      </template>
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0 text-muted-foreground"
        data-testid="files-import"
        :aria-label="t('documents.actions.import')"
        @click="openImport"
      >
        <ArrowDownToLine :size="14" />
        <span class="hidden @4xl:inline">{{ t("documents.actions.import") }}</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="shrink-0"
        data-testid="files-upload"
        :aria-label="t('documents.actions.upload')"
        @click="openUpload"
      >
        <Upload :size="14" />
        <span class="hidden @2xl:inline">{{ t("documents.actions.upload") }}</span>
      </Button>
    </TableToolbar>
  </div>
</template>
