<script setup lang="ts">
import type { NuxtError } from "#app";
import { Button } from "#console/components/ui/button";

/**
 * The error page's body, shared by the web and desktop shells: the status code,
 * what it means, and the ways out (back, try again, home).
 */
const props = defineProps<{ error: NuxtError }>();

const { t } = useI18n();

const code = computed(() => props.error.statusCode || 500);

const KEYS: Record<number, string> = {
	401: "unauthorized",
	403: "forbidden",
	404: "notFound",
};

const copy = computed(() => {
	const key = KEYS[code.value] ?? (code.value >= 500 ? "server" : "generic");
	return {
		title: t(`error.${key}.title`),
		description:
			key === "generic" && props.error.message
				? props.error.message
				: t(`error.${key}.description`),
	};
});

function goBack(): void {
	if (window.history.length > 1) window.history.back();
	else clearError({ redirect: "/" });
}

function retry(): void {
	window.location.reload();
}

function goHome(): void {
	clearError({ redirect: "/" });
}
</script>

<template>
  <div class="w-full max-w-sm text-center">
    <p class="text-[13px] tabular-nums text-muted-foreground">{{ code }}</p>
    <h1 class="mt-1 text-[17px] font-semibold tracking-tight text-foreground">
      {{ copy.title }}
    </h1>
    <p class="mt-1.5 text-[13px] text-muted-foreground">
      {{ copy.description }}
    </p>
    <div class="mt-6 flex flex-wrap items-center justify-center gap-2">
      <Button variant="ghost" size="sm" @click="goBack">
        {{ t("error.actions.goBack") }}
      </Button>
      <Button variant="outline" size="sm" @click="retry">
        {{ t("error.actions.retry") }}
      </Button>
      <Button size="sm" @click="goHome">
        {{ t("error.actions.home") }}
      </Button>
    </div>
  </div>
</template>
