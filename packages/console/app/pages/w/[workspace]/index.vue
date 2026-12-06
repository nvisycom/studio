<script setup lang="ts">
import { WithWorkspace } from "#console/components/pages/overview";

definePageMeta({
	pageCategory: "header.category.overview",
});

const { t } = useI18n();
useHead({ title: () => t("header.category.overview") });
</script>

<template>
  <WithWorkspace />
</template>
