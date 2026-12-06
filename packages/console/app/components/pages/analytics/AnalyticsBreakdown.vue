<script setup lang="ts">
import SectionHeader from "#console/components/shared/SectionHeader.vue";
import { ChevronRight } from "@lucide/vue";

/** One row of a breakdown: a label, its formatted value, and its share (0–1). */
export interface BreakdownRow {
	key: string;
	label: string;
	/** Preformatted display value, e.g. "1,284" or "3.2 GB". */
	value: string;
	/** Optional secondary detail, e.g. "210 files". */
	sub?: string;
	/** Share of the whole, 0–1, driving the proportion bar. */
	fraction: number;
	/** Opens the list behind the row (e.g. detections with this status). */
	to?: string;
}

/**
 * A breakdown table: one row per slice with its share as an inline bar, the
 * value, and the percentage. Rows with a `to` link to the items behind them.
 */
defineProps<{
	title: string;
	/** Small caption next to the title, e.g. "All time". */
	caption?: string;
	rows: BreakdownRow[];
	/** Shown when there are no rows. */
	emptyText: string;
}>();

const pct = (f: number) => `${Math.round(f * 100)}%`;
const NuxtLink = resolveComponent("NuxtLink");
</script>

<template>
  <section class="flex flex-col">
    <SectionHeader :title="title">
      <span v-if="caption" class="text-xs text-muted-foreground">
        {{ caption }}
      </span>
    </SectionHeader>
    <ul v-if="rows.length" class="divide-y divide-border/60 border-b border-border/60 text-[13px]">
      <li v-for="row in rows" :key="row.key">
        <component
          :is="row.to ? NuxtLink : 'div'"
          :to="row.to"
          class="group grid grid-cols-[minmax(0,1fr)_6rem_auto_2.75rem_1rem] items-center gap-3 px-4 py-2.5"
          :class="row.to && 'hover:bg-muted/50'"
        >
          <div class="min-w-0">
            <p class="truncate text-foreground">{{ row.label }}</p>
            <p v-if="row.sub" class="truncate text-xs text-muted-foreground">
              {{ row.sub }}
            </p>
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              class="h-full rounded-full bg-signal"
              :style="{
                width: `${Math.max(row.fraction * 100, row.fraction > 0 ? 3 : 0)}%`,
              }"
            />
          </div>
          <span class="text-right tabular-nums text-foreground">
            {{ row.value }}
          </span>
          <span class="text-right text-xs tabular-nums text-muted-foreground">
            {{ pct(row.fraction) }}
          </span>
          <ChevronRight
            v-if="row.to"
            :size="14"
            class="text-muted-foreground/50 transition-colors group-hover:text-foreground"
          />
          <span v-else />
        </component>
      </li>
    </ul>
    <p v-else class="border-b border-border/60 px-4 py-6 text-center text-[13px] text-muted-foreground">
      {{ emptyText }}
    </p>
  </section>
</template>
