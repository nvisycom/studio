<script setup lang="ts">
import type { NuxtError } from "#app";
import { ServerOff } from "@lucide/vue";
import { ErrorView } from "#console/components/shared";
import { Button } from "#console/components/ui/button";
import ThemeToggle from "#console/components/layout/preferences/ThemeToggle.vue";
import AppTitlebar from "~/components/AppTitlebar.vue";

const props = defineProps<{
	error: NuxtError;
}>();

const { t } = useI18n();

const { override, defaultUrl } = useApiBaseUrl();

// The transport-level "server unreachable" case, raised by the SDK plugin when a
// request's fetch rejects (no HTTP response) for a signed-in, self-hosted user.
// It's not an HTTP status page — it's "your server isn't answering", with the
// actions that actually help.
const isUnreachable = computed(
	() => props.error?.statusMessage === "server-unreachable",
);

// The server the app is pointed at, to name in the unreachable message.
const serverLabel = computed(() => override.value ?? defaultUrl);

// Retry a reachable-server attempt without a full webview reload (which flashes
// the whole page white). Clearing the error re-mounts the shell, whose workspace
// query re-runs against the server — the actual thing that failed.
function handleTryAgain(): void {
	clearError({ redirect: "/" });
}

// Take the user to the login screen, where the Server URL field and the
// pre-flight "Check server" check live — the place to re-check or change the URL.
//
// Clear the session first (locally — no network, the server is unreachable):
// the user is still authenticated with a token for the old/unreachable server,
// and the auth guard would otherwise bounce an authenticated visit to /auth/login
// straight back to "/", re-triggering the same failure. Changing the server means
// re-authenticating against it anyway, so dropping the stale session is correct.
const { clearAuth } = useAuth();
function handleServerSettings(): void {
	clearAuth();
	clearError({ redirect: "/auth/login" });
}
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
      <!-- Server unreachable: the self-hosted server isn't answering. Named, with
           the actions that resolve it — not a dead status code. -->
      <div v-if="isUnreachable" class="w-full max-w-sm text-center">
        <ServerOff
          :size="24"
          :stroke-width="1.5"
          class="mx-auto text-muted-foreground"
          aria-hidden="true"
        />
        <h1 class="mt-3 text-[17px] font-semibold tracking-tight text-foreground">
          {{ t("serverUnreachable.title") }}
        </h1>
        <p class="mt-1.5 text-[13px] text-muted-foreground">
          {{ t("serverUnreachable.description") }}
        </p>
        <p class="mt-2 truncate font-mono text-xs text-muted-foreground/80">
          {{ serverLabel }}
        </p>
        <div class="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button variant="outline" size="sm" @click="handleTryAgain">
            {{ t("error.actions.retry") }}
          </Button>
          <Button size="sm" @click="handleServerSettings">
            {{ t("serverUnreachable.serverSettings") }}
          </Button>
        </div>
      </div>

      <!-- Generic HTTP-code error (404 / 403 / 5xx / fatal). -->
      <ErrorView v-else :error="error" />
    </main>
  </div>
</template>
