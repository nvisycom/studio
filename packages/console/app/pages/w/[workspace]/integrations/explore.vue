<script setup lang="ts">
import { Puzzle } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import { EmptyState, SectionHeader } from "#console/components/shared";
import {
	FilterOptions,
	TableSearch,
	TableToolbar,
} from "#console/components/ui/virtual-table";
import {
	IntegrationRow,
	ConnectConnectionDialog,
	ConnectLlmDialog,
	ConnectFileServiceDialog,
} from "#console/components/pages/integrations";
import { HeaderSocket, SectionTabs } from "#console/components/layout/header";

const { t } = useI18n();

// Server-only: hidden from the nav for a local workspace; redirect out if its
// route is reached directly (bookmark / command menu) while local.
useServerOnlyPage();
const sectionTabs = useSectionTabs();

useHead({ title: "Explore Providers" });

definePageMeta({
	pageCategory: "header.category.integrations",
});

// Filters, availability, and the mapped card lists.
const {
	searchQuery,
	statusFilter,
	hasActiveFilters,
	sections,
	noResults,
	clearAllFilters,
} = useExploreProviders();

// Connect flow: dialog state, routing, and the connect submits.
const {
	connect,
	seed,
	storageOpen,
	storageProvider,
	llmOpen,
	llmProvider,
	fileServiceOpen,
	fileServiceProvider,
	submitStorage,
	submitLlm,
	submitOAuth,
	isCreating,
	isStartingOAuth,
} = useConnectProvider();
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- The section's tabs, then search and the Filter menu on the right. -->
    <HeaderSocket>
      <SectionTabs :tabs="sectionTabs.integrations.value" />
    </HeaderSocket>
    <HeaderSocket end>
      <TableToolbar
        in-header
        :active-filters="Number(statusFilter !== 'all')"
        @reset="clearAllFilters"
      >
        <template #search>
          <TableSearch
            v-model="searchQuery"
            :placeholder="t('connections.forms.search.placeholder')"
          />
        </template>
        <template #filters>
          <FilterOptions
            v-model="statusFilter"
            :label="t('connections.explore.filters.label')"
            :options="[
              { value: 'all', label: t('connections.explore.filters.allStatus') },
              { value: 'available', label: t('connections.explore.filters.availableOnly') },
              { value: 'unavailable', label: t('connections.explore.filters.unavailableOnly') },
            ]"
          />
        </template>
      </TableToolbar>
    </HeaderSocket>

    <EmptyState
      v-if="noResults"
      class="flex-1"
      :icon="Puzzle"
      :title="t('connections.explore.noResults')"
      :description="t('connections.explore.noResultsHint')"
    >
      <Button
        v-if="hasActiveFilters"
        variant="outline"
        size="sm"
        @click="clearAllFilters"
      >
        {{ t("connections.explore.clearFilters") }}
      </Button>
    </EmptyState>

    <!-- One section per category of services, then the SDKs and automation
         tools, which live outside the console. -->
    <div v-else class="min-h-0 flex-1 overflow-y-auto">
      <section
        v-for="section in sections"
        :key="section.key"
        :aria-label="section.title"
      >
        <SectionHeader :title="section.title" :count="section.cards.length" />
        <IntegrationRow
          v-for="card in section.cards"
          :key="card.id"
          :provider="card"
          @connect="connect"
        />
      </section>
    </div>

    <ConnectConnectionDialog
      v-model:open="storageOpen"
      :provider="storageProvider"
      :provider-name="seed.name"
      :provider-icon="seed.icon"
      :is-loading="isCreating"
      @connect="submitStorage"
    />
    <ConnectLlmDialog
      v-model:open="llmOpen"
      :provider="llmProvider"
      :is-loading="isCreating"
      @connect="submitLlm"
    />
    <ConnectFileServiceDialog
      v-model:open="fileServiceOpen"
      :provider="fileServiceProvider"
      :provider-name="seed.name"
      :provider-icon="seed.icon"
      :is-loading="isStartingOAuth"
      @connect="submitOAuth"
    />
  </div>
</template>
