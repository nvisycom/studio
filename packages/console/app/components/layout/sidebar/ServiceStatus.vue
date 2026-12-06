<script setup lang="ts">
import { AppHealth } from "#console/components/layout/footer";

/**
 * The server's health, shown only when something is wrong: a status dot and
 * what it means, at the foot of the sidebar. Nothing shows while healthy or
 * still checking, nor without a server (desktop, signed out).
 */
const { t } = useI18n();
const { currentStatus, labelKey, isLoading, hasError } = useHealth();
const { isDesktop } = usePlatform();
const { isAuthenticated } = useAuth();

const show = computed(
	() =>
		!(isDesktop.value && !isAuthenticated.value) &&
		!isLoading.value &&
		(hasError.value || currentStatus.value !== "healthy"),
);
const label = computed(() =>
	hasError.value ? t("health.tooltip.unavailable") : t(labelKey.value),
);
</script>

<template>
  <div
    v-if="show"
    class="flex h-7 items-center gap-2 px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:justify-center"
  >
    <AppHealth />
    <span class="truncate group-data-[collapsible=icon]:hidden">{{ label }}</span>
  </div>
</template>
