<script setup lang="ts">
import { FolderSync, Loader2 } from "@lucide/vue";
import { toast } from "vue-sonner";
import { Button } from "#console/components/ui/button";
import SettingsSection from "./SettingsSection.vue";

/**
 * Desktop-only card for the watched folder: files dropped into the chosen folder
 * auto-upload to this workspace. Shown on the shared Data settings page (gated by
 * `usePlatform().isDesktop`); the Tauri access is behind
 * {@link useWatchedFolder}, so this imports no Tauri and is inert on the web.
 */
const props = defineProps<{
	/** The id of the workspace a newly-set folder feeds (the one being configured). */
	workspaceId: string;
}>();

const { t } = useI18n();
const { watchedFolder } = useWatchedFolder();

const config = ref<{ folder: string; workspaceId: string } | null>(null);
const busy = ref(false);

onMounted(async () => {
	const get = watchedFolder.value.get;
	if (get) config.value = await get().catch(() => null);
});

// Whether the current watch feeds a *different* workspace than this page's.
const boundElsewhere = computed(
	() => !!config.value && config.value.workspaceId !== props.workspaceId,
);

async function choose() {
	const set = watchedFolder.value.set;
	if (!set || busy.value) return;
	busy.value = true;
	try {
		const result = await set(props.workspaceId);
		if (result) config.value = result; // null = the user cancelled the picker
	} catch (err) {
		toast.error(t("settings.watchedFolder.errors.setFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	} finally {
		busy.value = false;
	}
}

async function stop() {
	const clear = watchedFolder.value.clear;
	if (!clear || busy.value) return;
	busy.value = true;
	try {
		await clear();
		config.value = null;
	} catch (err) {
		toast.error(t("settings.watchedFolder.errors.clearFailed"), {
			description: getErrorMessage(err, t("common.errors.tryAgain")),
		});
	} finally {
		busy.value = false;
	}
}
</script>

<template>
  <SettingsSection
    :title="t('settings.watchedFolder.title')"
    :description="t('settings.watchedFolder.description')"
  >
    <div class="flex flex-wrap items-center gap-4 px-4 py-3.5 text-[13px]">
      <div class="min-w-0 flex-[1_1_17.5rem]">
        <p class="font-medium text-foreground">
          <span v-if="config" class="flex items-center gap-2">
            <FolderSync :size="15" class="shrink-0 text-muted-foreground" />
            <span class="truncate font-mono text-xs">{{ config.folder }}</span>
          </span>
          <span v-else class="text-muted-foreground">{{
            t("settings.watchedFolder.none")
          }}</span>
        </p>
        <p v-if="boundElsewhere" class="mt-0.5 text-xs text-amber-600">
          {{ t("settings.watchedFolder.boundElsewhere") }}
        </p>
        <p v-else class="mt-0.5 text-xs text-muted-foreground">
          {{ t("settings.watchedFolder.hint") }}
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        <Button
          v-if="config"
          variant="ghost"
          size="sm"
          :disabled="busy"
          @click="stop"
        >
          {{ t("settings.watchedFolder.stop") }}
        </Button>
        <Button
          size="sm"
          variant="outline"
          :disabled="busy"
          @click="choose"
        >
          <Loader2 v-if="busy" :size="14" class="animate-spin" />
          {{
            config
              ? t("settings.watchedFolder.change")
              : t("settings.watchedFolder.choose")
          }}
        </Button>
      </div>
    </div>
  </SettingsSection>
</template>
