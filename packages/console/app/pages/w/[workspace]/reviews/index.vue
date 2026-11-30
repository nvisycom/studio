<script setup lang="ts">
import { ReviewsList } from "#console/components/pages/reviews";

/** All reviews in the active workspace, with status and assignee filters. */
const { t } = useI18n();

// Reviews require server-backed workspace accounts.
useServerOnlyPage();

useHead({ title: () => t("reviews.title") });

definePageMeta({
	pageCategory: "header.category.reviews",
});
</script>

<template>
  <!-- Fixed-height page so the table fills and scrolls (like /documents). -->
  <div class="flex flex-1 flex-col gap-4 p-4 pt-4 pb-6 h-[calc(100vh-5.5rem)]">
    <div class="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 min-h-0">
      <ReviewsList />
    </div>
  </div>
</template>
