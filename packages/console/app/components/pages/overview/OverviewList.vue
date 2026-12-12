<script setup lang="ts">
import { ArrowRight } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import { Skeleton } from "#console/components/ui/skeleton";
import SectionHeader from "#console/components/shared/SectionHeader.vue";

/**
 * A titled section of the overview: a header row with an optional "View
 * all" link, dense rows (the default slot, rendered as `<li>`s), and a
 * one-line empty state that carries the action to fill it. A load that failed
 * says so with a retry, in the empty state's place or after the rows it has,
 * so a failure never reads as "nothing here".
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
	/** Why the section's rows couldn't load. */
	error?: unknown;
}>();

const emit = defineEmits<{
	/** Fired by the retry on a failed load. */
	retry: [];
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
      <li v-if="error" class="flex h-10 items-center gap-3 px-4 text-xs text-muted-foreground">
        <span class="min-w-0 flex-1 truncate">{{ t("common.errors.loadFailed") }}</span>
        <Button variant="ghost" size="sm" @click="emit('retry')">
          {{ t("error.actions.retry") }}
        </Button>
      </li>
    </ul>
    <div
      v-else-if="error"
      class="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3 text-[13px] text-muted-foreground"
    >
      <span>{{ t("common.errors.loadFailed") }}</span>
      <Button variant="ghost" size="sm" @click="emit('retry')">
        {{ t("error.actions.retry") }}
      </Button>
    </div>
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
