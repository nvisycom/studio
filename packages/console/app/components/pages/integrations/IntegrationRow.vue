<script setup lang="ts">
import { ArrowUpRight, Check, Info } from "@lucide/vue";
import type { CardProvider } from "#console/composables/integrations/useExploreProviders";
import { Badge } from "#console/components/ui/badge";
import { Button } from "#console/components/ui/button";
import ProviderLogo from "./ProviderLogo.vue";

/**
 * One integration as a row: its logo, name, and what it does, then on the
 * right: Connect, Not configured (this deployment hasn't set it up), Coming
 * soon, or, for one that lives outside the console, a link to it, named by its
 * package. A workspace can hold several connections to one service (two
 * Drive accounts, two buckets), so one already connected shows Connected (a
 * link to them) beside Connect.
 */
const props = defineProps<{ provider: CardProvider }>();
const emit = defineEmits<{ connect: [id: string] }>();

const { t } = useI18n();

const external = computed(() => props.provider.kind === "recommendation");
const dimmed = computed(() => props.provider.availability !== "available");

/** The link's label: the package to install, else the site ("npmjs.com"). */
const linkLabel = computed(() => {
	if (props.provider.packageName) return props.provider.packageName;
	const url = props.provider.externalUrl;
	if (!url) return "";
	try {
		return new URL(url).hostname.replace(/^www\./, "");
	} catch {
		return url;
	}
});
</script>

<template>
  <div
    class="grid h-11 grid-cols-[1.75rem_minmax(9rem,14rem)_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 px-4 text-[13px] hover:bg-muted/40"
  >
    <ProviderLogo :src="provider.icon" :dimmed="dimmed" />
    <span class="flex min-w-0 items-center gap-1.5">
      <span class="truncate font-medium text-foreground">{{ provider.name }}</span>
      <Badge v-if="provider.isNew">{{ t("connections.explore.badges.new") }}</Badge>
    </span>
    <span class="truncate text-muted-foreground">
      {{ provider.description }}
    </span>

    <span class="flex min-w-28 items-center justify-end gap-2">
      <NuxtLink
        v-if="provider.connectedTo"
        :to="provider.connectedTo"
        class="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-xs text-emerald-600 hover:bg-muted dark:text-emerald-400"
      >
        <Check :size="14" />
        {{ t("connections.actions.connected") }}
      </NuxtLink>
      <span
        v-if="provider.availability === 'unconfigured'"
        class="flex items-center gap-1.5 text-xs text-muted-foreground"
        :title="t('connections.explore.notConfiguredHint')"
      >
        {{ t("connections.actions.notConfigured") }}
        <Info :size="13" aria-hidden="true" />
      </span>
      <span
        v-else-if="provider.availability === 'comingSoon'"
        class="text-xs text-muted-foreground/70"
      >
        {{ t("connections.actions.comingSoon") }}
      </span>
      <a
        v-else-if="external && provider.externalUrl"
        :href="provider.externalUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        {{ linkLabel }}
        <ArrowUpRight :size="13" aria-hidden="true" />
      </a>
      <Button
        v-else-if="!external"
        variant="outline"
        size="sm"
        @click="emit('connect', provider.id)"
      >
        {{ t("connections.actions.connect") }}
      </Button>
    </span>
  </div>
</template>
