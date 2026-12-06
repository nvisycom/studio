<script setup lang="ts">
import ThemeToggle from "#console/components/layout/preferences/ThemeToggle.vue";
import LanguageSwitcher from "#console/components/layout/preferences/LanguageSwitcher.vue";
import { NvisyLogo } from "#console/components/brand";

/*
 * The sign-in surfaces: one narrow column on a plain ground, the brand mark
 * above it, and nothing competing with the form. The mark's dots arrive in
 * sequence once on load (the dissolve, played forward); every other element is
 * still. A page with more to show than a form (certificate verification) sets
 * `authWide` in its page meta for a wider column.
 */
const { t } = useI18n();
const route = useRoute();

const LINKS = [
	{ key: "privacy", href: "https://nvisy.com/legal/privacy-policy" },
	{ key: "terms", href: "https://nvisy.com/legal/terms-of-service" },
	{ key: "docs", href: "https://docs.nvisy.com" },
] as const;
</script>

<template>
  <!-- The page doesn't scroll (html and body hide overflow), so this does:
       centred while it fits, scrolling when a short window can't hold it. -->
  <div class="flex h-svh flex-col overflow-y-auto bg-background">
    <main class="flex flex-1 items-center justify-center px-6 py-16">
      <div
        class="w-full"
        :class="route.meta.authWide ? 'max-w-3xl' : 'max-w-[22rem]'"
      >
        <NuxtLink
          to="/"
          class="auth-mark mx-auto mb-6 flex size-20 items-center justify-center rounded-xl text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <NvisyLogo :size="80" />
        </NuxtLink>
        <slot />
      </div>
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

<style scoped>
/* The mark's three dots arrive left to right, each settling at its own
   dissolve opacity (set on the SVG) once its animation ends. */
.auth-mark :deep(circle) {
	animation: dot-in 420ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards;
}
.auth-mark :deep(circle:nth-child(2)) {
	animation-delay: 110ms;
}
.auth-mark :deep(circle:nth-child(3)) {
	animation-delay: 220ms;
}

@keyframes dot-in {
	from {
		opacity: 0;
		transform: translateX(-6px);
	}
}

@media (prefers-reduced-motion: reduce) {
	.auth-mark :deep(circle) {
		animation: none;
	}
}
</style>
