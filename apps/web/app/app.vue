<script setup lang="ts">
import { Toaster } from "#console/components/ui/sonner";
import CreateWorkspaceSheet from "#console/components/shared/CreateWorkspaceSheet.vue";
import "vue-sonner/style.css";
import ErrorPage from "~/error.vue";

const error = useError();
// The create-workspace sheet is one per app: every trigger (the switcher, the
// command menu, onboarding) opens this instance through useCreateWorkspace.
const { isOpen: createWorkspaceOpen } = useCreateWorkspace();
// A session that ends (a 401 sends the app to login) closes it, so it isn't left
// over the sign-in page.
const { isAuthenticated } = useAuth();
watch(isAuthenticated, (signedIn) => {
	if (!signedIn) createWorkspaceOpen.value = false;
});

// Title: a page sets its own via `useHead({ title })` and it renders as
// "<title> · Nvisy"; a page with no title (or the home page, whose title is just
// "Nvisy") shows plain "Nvisy" instead of the doubled "Nvisy · Nvisy". A function
// titleTemplate can't live in nuxt.config (must be serializable), so it lives here.
useHead({
	titleTemplate: (title) =>
		!title || title === "Nvisy" ? "Nvisy" : `${title} · Nvisy`,
});
</script>

<template>
  <div>
    <NuxtRouteAnnouncer />
    <ErrorPage v-if="error" :error="error" />
    <NuxtLayout v-else>
      <NuxtPage />
    </NuxtLayout>
    <ClientOnly>
      <Toaster />
      <CreateWorkspaceSheet v-model:open="createWorkspaceOpen" />
    </ClientOnly>
  </div>
</template>
