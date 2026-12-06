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
  <!-- Edge to edge in the content panel; the table fills and scrolls. -->
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex min-h-0 w-full flex-1 flex-col">
      <ReviewsList />
    </div>
  </div>
</template>
