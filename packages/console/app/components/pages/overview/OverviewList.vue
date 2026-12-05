<script setup lang="ts">
import { ArrowRight } from "@lucide/vue";
import { Skeleton } from "#console/components/ui/skeleton";
import SectionHeader from "#console/components/shared/SectionHeader.vue";

/**
 * A titled section of the overview: a header row with an optional "View
 * all" link, dense rows (the default slot, rendered as `<li>`s), and a
 * one-line empty state that carries the action to fill it.
 */
defineProps<{
	title: string;
	/** Count shown next to the title, e.g. how many reviews are waiting. */
	count?: number;
	viewAllTo?: string;
	isEmpty: boolean;
	isLoading?: boolean;
	emptyText: string;
	emptyAction?: { label: string; to: string };
}>();

const { t } = useI18n();
</script>

<template>
  <!-- An edge-to-edge section: a shaded header row with the title, its count,
       and "View all", then its rows on hairlines. -->
  <section class="flex flex-col">
    <SectionHeader :title="title" :count="count">
      <NuxtLink
        v-if="viewAllTo && !isEmpty"
        :to="viewAllTo"
        class="text-xs text-muted-foreground hover:text-foreground"
      >
        {{ t("overview.viewAll") }}
      </NuxtLink>
    </SectionHeader>

    <div v-if="isLoading" class="flex flex-col gap-2 border-b border-border/60 p-4">
      <Skeleton v-for="i in 3" :key="i" class="h-5 w-full" />
    </div>
    <ul
      v-else-if="!isEmpty"
      class="divide-y divide-border/60 border-b border-border/60 text-[13px]"
    >
      <slot />
    </ul>
    <div
      v-else
      class="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3 text-[13px] text-muted-foreground"
    >
      <span>{{ emptyText }}</span>
      <NuxtLink
        v-if="emptyAction"
        :to="emptyAction.to"
        class="group flex shrink-0 items-center gap-1 font-medium text-foreground"
      >
        {{ emptyAction.label }}
        <ArrowRight :size="14" class="group-hover:translate-x-0.5" />
      </NuxtLink>
    </div>
  </section>
</template>
