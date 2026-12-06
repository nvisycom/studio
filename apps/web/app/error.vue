<script setup lang="ts">
import type { NuxtError } from "#app";
import { ErrorView } from "#console/components/shared";
import ThemeToggle from "#console/components/layout/preferences/ThemeToggle.vue";

defineProps<{ error: NuxtError }>();
</script>

<template>
  <div class="flex min-h-screen flex-col bg-background">
    <header class="flex items-center justify-between px-6 py-4">
      <NuxtLink
        to="/"
        class="text-[15px] font-semibold tracking-tight text-foreground hover:opacity-80"
      >
        nvisy
      </NuxtLink>
      <ThemeToggle />
    </header>
    <main class="flex flex-1 items-center justify-center px-4 pb-24">
      <ErrorView :error="error" />
    </main>
  </div>
</template>
