<script setup lang="ts">
import { ArrowRight } from "@lucide/vue";
import { Skeleton } from "#console/components/ui/skeleton";

/**
 * A titled list card on the overview: a header with an optional "View all"
 * link, dense rows (the default slot, rendered as `<li>`s), and a one-line empty
 * state that carries the action to fill it.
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
  <section class="flex flex-col rounded-xl border border-border/60 bg-card">
    <header
      class="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3"
    >
      <h3 class="flex items-center gap-2 text-sm font-medium text-foreground">
        {{ title }}
        <span
          v-if="count"
          class="rounded-full bg-muted px-1.5 text-xs font-medium tabular-nums text-muted-foreground"
        >
          {{ count }}
        </span>
      </h3>
      <NuxtLink
        v-if="viewAllTo && !isEmpty"
        :to="viewAllTo"
        class="text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        {{ t("overview.viewAll") }}
      </NuxtLink>
    </header>

    <div v-if="isLoading" class="flex flex-col gap-2 p-4">
      <Skeleton v-for="i in 3" :key="i" class="h-5 w-full" />
    </div>
    <ul v-else-if="!isEmpty" class="divide-y divide-border/50">
      <slot />
    </ul>
    <div
      v-else
      class="flex items-center justify-between gap-3 px-4 py-3.5 text-sm text-muted-foreground"
    >
      <span>{{ emptyText }}</span>
      <NuxtLink
        v-if="emptyAction"
        :to="emptyAction.to"
        class="group flex shrink-0 items-center gap-1 font-medium text-foreground"
      >
        {{ emptyAction.label }}
        <ArrowRight
          :size="14"
          class="transition-transform group-hover:translate-x-0.5"
        />
      </NuxtLink>
    </div>
  </section>
</template>
