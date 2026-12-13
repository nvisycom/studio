<script setup lang="ts">
import { ServerOff } from "@lucide/vue";
import { Button } from "#console/components/ui/button";

/**
 * "Your server isn't answering", for a signed-in user whose workspace list
 * can't reach the server even after its retries. Names the server and offers
 * the actions that help: try again, or go change the server.
 */
const emit = defineEmits<{
	retry: [];
}>();

const { t } = useI18n();
const { override, defaultUrl } = useApiBaseUrl();

// The server the app is pointed at, to name in the message.
const serverLabel = computed(() => override.value ?? defaultUrl);

// The Server URL field and its pre-flight check live on the login screen. The
// session goes first, locally (the server can't be told): it belongs to the
// unreachable server, and the auth guard would otherwise send a signed-in visit
// to the login screen straight back here. Changing the server means signing in
// to it anyway.
const { clearAuth } = useAuth();
function openServerSettings(): void {
	clearAuth();
	navigateTo("/auth/login");
}
</script>

<template>
  <div class="w-full max-w-sm text-center">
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
      <Button variant="outline" size="sm" @click="emit('retry')">
        {{ t("error.actions.retry") }}
      </Button>
      <Button size="sm" @click="openServerSettings">
        {{ t("serverUnreachable.serverSettings") }}
      </Button>
    </div>
  </div>
</template>
