<script setup lang="ts">
import { ListFilter, Search, X } from "@lucide/vue";
import { ConfidenceDots } from "#console/components/pages/studio/entities";
import { Button } from "#console/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#console/components/ui/dropdown-menu";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
} from "#console/components/ui/input-group";
import {
	type AuditList,
	CONFIDENCE_LEVELS,
} from "#console/composables/studio/useAuditList";

/**
 * The audit list's filter bar: a search, then a menu of how the list is
 * grouped, the confidence levels, placements and labels it shows (ticked is
 * shown), and which pages it covers. It edits the list's own state (see
 * `useAuditList`).
 */
const props = defineProps<{ list: AuditList }>();
const { t } = useI18n();

// The list's refs, held for the template, which unwraps (and binds) only its
// own top-level refs.
const {
	search,
	groupBy,
	pageScope,
	excludedLevels,
	excludedPlacements,
	excludedLabels,
	allLabelGroups,
	placementCounts,
	totalCount,
	onScreenCount,
	hasVisiblePages,
	menuFilterCount,
	paginated,
	toggleLevel,
	togglePlacement,
	toggleLabelFilter,
	clearMenuFilters,
} = props.list;
</script>

<template>
  <div class="flex shrink-0 items-center gap-1 border-b border-border/60 px-2 py-1.5">
    <InputGroup class="h-7 flex-1">
      <InputGroupAddon>
        <Search :size="13" />
      </InputGroupAddon>
      <InputGroupInput
        v-model="search"
        class="text-[13px]"
        :placeholder="t('studio.audit.filter.search')"
        :aria-label="t('studio.audit.filter.search')"
      />
      <InputGroupAddon v-if="search" align="inline-end">
        <InputGroupButton
          size="icon-xs"
          :aria-label="t('studio.audit.filter.clearSearch')"
          @click="search = ''"
        >
          <X :size="12" />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>

    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button
          variant="ghost"
          size="icon"
          class="relative size-7 text-muted-foreground"
          :aria-label="t('studio.audit.filter.title')"
          :title="t('studio.audit.filter.title')"
        >
          <ListFilter :size="14" />
          <span
            v-if="menuFilterCount"
            class="absolute -top-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-primary text-[9px] text-primary-foreground tabular-nums"
          >
            {{ menuFilterCount }}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-60">
        <!-- How the list is grouped: a view, not a filter. -->
        <template v-if="paginated">
          <DropdownMenuLabel class="text-xs text-muted-foreground">
            {{ t("studio.audit.filter.groupBy") }}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup v-model="groupBy">
            <DropdownMenuRadioItem value="label" @select.prevent>
              {{ t("studio.audit.filter.byLabel") }}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="page" @select.prevent>
              {{ t("studio.audit.filter.byPage") }}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
        </template>
        <DropdownMenuLabel class="text-xs text-muted-foreground">
          {{ t("studio.audit.filter.confidence") }}
        </DropdownMenuLabel>
        <DropdownMenuCheckboxItem
          v-for="level in CONFIDENCE_LEVELS"
          :key="level"
          :model-value="!excludedLevels.has(level)"
          @update:model-value="toggleLevel(level)"
          @select.prevent
        >
          <ConfidenceDots :level="level" />
          {{ t(`studio.audit.filter.level.${level}`) }}
        </DropdownMenuCheckboxItem>
        <template v-if="placementCounts.length > 1">
          <DropdownMenuSeparator />
          <DropdownMenuLabel class="text-xs text-muted-foreground">
            {{ t("studio.audit.filter.location") }}
          </DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            v-for="{ placement, count } in placementCounts"
            :key="placement"
            :model-value="!excludedPlacements.has(placement)"
            @update:model-value="togglePlacement(placement)"
            @select.prevent
          >
            {{ t(`studio.audit.filter.placement.${placement}`) }}
            <span class="ml-auto text-xs text-muted-foreground tabular-nums">
              {{ count }}
            </span>
          </DropdownMenuCheckboxItem>
        </template>
        <!-- Which pages the list covers: a choice, not a kind to hide. -->
        <template v-if="hasVisiblePages">
          <DropdownMenuSeparator />
          <DropdownMenuLabel class="text-xs text-muted-foreground">
            {{ t("studio.audit.filter.pages") }}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup v-model="pageScope">
            <DropdownMenuRadioItem value="all" @select.prevent>
              {{ t("studio.audit.filter.allPages") }}
              <span class="ml-auto text-xs text-muted-foreground tabular-nums">
                {{ totalCount }}
              </span>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="screen" @select.prevent>
              {{ t("studio.audit.filter.onScreen") }}
              <span class="ml-auto text-xs text-muted-foreground tabular-nums">
                {{ onScreenCount }}
              </span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </template>
        <DropdownMenuSeparator />
        <DropdownMenuLabel class="text-xs text-muted-foreground">
          {{ t("studio.audit.filter.labels") }}
        </DropdownMenuLabel>
        <div class="max-h-64 overflow-y-auto">
          <DropdownMenuCheckboxItem
            v-for="group in allLabelGroups"
            :key="group.key"
            :model-value="!excludedLabels.has(group.label)"
            @update:model-value="toggleLabelFilter(group.label)"
            @select.prevent
          >
            <span
              class="category-dot size-1.5! shrink-0"
              :data-category="group.category ?? undefined"
              aria-hidden="true"
            />
            <span class="min-w-0 truncate">{{ group.name }}</span>
            <span class="ml-auto text-xs text-muted-foreground tabular-nums">
              {{ group.count }}
            </span>
          </DropdownMenuCheckboxItem>
        </div>
        <template v-if="menuFilterCount">
          <DropdownMenuSeparator />
          <DropdownMenuItem @select="clearMenuFilters">
            {{ t("studio.audit.filter.clear") }}
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
</template>
