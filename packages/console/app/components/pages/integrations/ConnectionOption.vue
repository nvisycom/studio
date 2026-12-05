<script setup lang="ts">
import type { WorkspaceConnection } from "@nvisy/sdk/datatypes";
import { providerIcon, providerLabel } from "#console/utils/connections";
import ProviderLogo from "./ProviderLogo.vue";

/**
 * A connection to pick in a dialog: its logo, name and service, then whatever
 * the dialog puts after (a check, a chevron).
 */
defineProps<{ connection: WorkspaceConnection; selected?: boolean }>();
</script>

<template>
  <button
    type="button"
    class="group flex w-full items-center gap-3 rounded-md px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    :class="selected ? 'bg-muted' : 'hover:bg-muted/50'"
  >
    <ProviderLogo
      :src="providerIcon(connection.provider)"
      :alt="connection.provider"
    />
    <span class="min-w-0 flex-1">
      <span class="block truncate text-[13px] font-medium text-foreground">
        {{ connection.displayName }}
      </span>
      <span class="block truncate text-xs text-muted-foreground">
        {{ providerLabel(connection.provider) }}
      </span>
    </span>
    <slot />
  </button>
</template>
