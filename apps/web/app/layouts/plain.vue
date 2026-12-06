<script setup lang="ts">
import ThemeToggle from "#console/components/layout/preferences/ThemeToggle.vue";
import LanguageSwitcher from "#console/components/layout/preferences/LanguageSwitcher.vue";
import { NvisyWordmark } from "#console/components/brand";

/*
 * A frame with no sidebar for signed-in pages outside a workspace: the "/"
 * resolver, which redirects into one, and the first-run onboarding. The
 * wordmark heads it and the footer matches the sign-in screens'.
 */
const { t } = useI18n();

const LINKS = [
	{ key: "privacy", href: "https://nvisy.com/legal/privacy-policy" },
	{ key: "terms", href: "https://nvisy.com/legal/terms-of-service" },
	{ key: "docs", href: "https://docs.nvisy.com" },
] as const;
</script>

<template>
  <div class="flex min-h-svh flex-col bg-background">
    <header class="px-6 py-4">
      <NuxtLink
        to="/"
        class="inline-flex text-foreground transition-opacity hover:opacity-80"
      >
        <NvisyWordmark :size="24" />
      </NuxtLink>
    </header>

    <main class="flex flex-1 items-center justify-center px-4 py-8">
      <slot />
    </main>

    <footer
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-xs text-muted-foreground sm:px-6"
    >
      <nav class="flex flex-wrap items-center gap-x-4 gap-y-1">
        <a
          v-for="link in LINKS"
          :key="link.key"
          :href="link.href"
          target="_blank"
          rel="noopener"
          class="transition-colors hover:text-foreground"
        >
          {{ t(`auth.footer.${link.key}`) }}
        </a>
      </nav>
      <div class="flex items-center">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
    </footer>
  </div>
</template>
