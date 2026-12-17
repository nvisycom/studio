<script setup lang="ts">
import type { NuxtError } from "#app";
import { ErrorView } from "#console/components/shared";
import ThemeToggle from "#console/components/layout/preferences/ThemeToggle.vue";
import AppTitlebar from "~/components/AppTitlebar.vue";

defineProps<{
	error: NuxtError;
}>();
</script>

<template>
  <div class="relative flex min-h-screen flex-col bg-background">
    <!-- The error boundary renders outside app.vue, so it doesn't inherit the
         title bar from there — mount it here so the window stays draggable and
         the traffic lights have their band. -->
    <AppTitlebar />
    <header class="app-titlebar-inset flex items-center justify-end px-6 py-4">
      <ThemeToggle />
    </header>

    <main class="flex flex-1 items-center justify-center px-4 pb-24">
      <ErrorView :error="error" />
    </main>
  </div>
</template>
