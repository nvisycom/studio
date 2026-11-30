<script setup lang="ts">
import { Search } from "@lucide/vue";
import { Input } from "#console/components/ui/input";
const value = defineModel<string>({ default: "" });
defineProps<{ placeholder: string }>();
</script>
<template>
  <div class="relative min-w-0">
    <Search :size="14" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
    <Input v-model="value" :placeholder="placeholder" :aria-label="placeholder" class="h-8 pl-8" />
  </div>
</template>
