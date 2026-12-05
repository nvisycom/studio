<script setup lang="ts">
import { Plus } from "@lucide/vue";
import { Button } from "#console/components/ui/button";

/**
 * One kind of name a policy's rules can use (scopes, labels, matchers): its
 * title and count, what it's for, the way to add one, then a box of rows.
 */
defineProps<{
	title: string;
	count: number;
	hint: string;
	addLabel: string;
	readonly?: boolean;
}>();
defineEmits<{ add: [] }>();

const { t } = useI18n();
</script>

<template>
  <section>
    <div class="flex items-center gap-2">
      <h2 class="text-[13px] font-medium">{{ title }}</h2>
      <span class="text-[13px] tabular-nums text-muted-foreground">{{ count }}</span>
      <Button
        v-if="!readonly"
        variant="ghost"
        size="sm"
        class="ml-auto text-muted-foreground"
        @click="$emit('add')"
      >
        <Plus :size="14" />
        {{ addLabel }}
      </Button>
    </div>
    <p class="mb-2.5 text-[13px] text-muted-foreground">{{ hint }}</p>
    <div class="divide-y divide-border/60 rounded-lg border border-border/60">
      <slot />
      <p v-if="!count" class="px-3 py-3 text-[13px] text-muted-foreground">
        {{ t("policies.editor.noneYet") }}
      </p>
    </div>
  </section>
</template>
