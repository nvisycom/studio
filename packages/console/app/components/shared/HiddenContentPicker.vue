<script setup lang="ts">
import type { HiddenContentPolicy } from "@nvisy/sdk/datatypes";
import { Switch } from "#console/components/ui/switch";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "#console/components/ui/toggle-group";
import {
	ALWAYS_STRIPPED_KINDS,
	type ChoosableHiddenKind,
	HIDDEN_KIND_GROUPS,
	keepsKind,
	reviewsRemovals,
	sharedChoice,
	withEveryKind,
	withKind,
	withReview,
} from "#console/utils/hidden-content";

/**
 * What becomes of a document's hidden content: each kind kept (and scanned
 * like the document's text) or removed, and whether what's removed is first
 * listed for a reviewer, who can keep any item of it. The first row keeps or
 * removes every kind at once; kinds removed whatever is asked are named
 * underneath.
 */
const model = defineModel<HiddenContentPolicy>({ required: true });
const { t, locale } = useI18n();

type Choice = "remove" | "keep";
const CHOICES: readonly Choice[] = ["remove", "keep"];

/** The choice every kind shares, if they share one. */
const shared = computed(() => sharedChoice(model.value));

const choiceOf = (kind: ChoosableHiddenKind): Choice =>
	keepsKind(model.value, kind) ? "keep" : "remove";

const isChoice = (value: unknown): value is Choice =>
	value === "remove" || value === "keep";

function setAll(value: unknown) {
	if (isChoice(value))
		model.value = withEveryKind(model.value, value === "keep");
}
function setKind(kind: ChoosableHiddenKind, value: unknown) {
	if (isChoice(value))
		model.value = withKind(model.value, kind, value === "keep");
}

const review = computed({
	get: () => reviewsRemovals(model.value),
	set: (on: boolean) => {
		model.value = withReview(model.value, on);
	},
});

const alwaysRemoved = computed(() =>
	new Intl.ListFormat(locale.value, { type: "conjunction" }).format(
		ALWAYS_STRIPPED_KINDS.map((kind) => t(`common.contentKind.${kind}`)),
	),
);
</script>

<template>
  <div class="flex flex-col text-[13px]">
    <label class="flex cursor-pointer items-start gap-3 px-2.5 py-2.5">
      <span class="min-w-0 flex-1">
        <span class="block font-medium">{{ t("hiddenContent.review") }}</span>
        <span class="mt-0.5 block text-xs text-muted-foreground">
          {{ t("hiddenContent.reviewHint") }}
        </span>
      </span>
      <Switch v-model="review" class="mt-0.5 shrink-0" />
    </label>

    <div class="flex items-center gap-3 border-t border-border/60 px-2.5 py-2">
      <span class="min-w-0 flex-1 truncate font-medium">{{ t("hiddenContent.all") }}</span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        :model-value="shared"
        @update:model-value="setAll"
      >
        <ToggleGroupItem
          v-for="choice in CHOICES"
          :key="choice"
          :value="choice"
          :title="t(`hiddenContent.choiceHint.${choice}`)"
          class="h-6 px-2 text-xs"
        >
          {{ t(`hiddenContent.choice.${choice}`) }}
        </ToggleGroupItem>
      </ToggleGroup>
    </div>

    <section
      v-for="group in HIDDEN_KIND_GROUPS"
      :key="group.key"
      class="border-t border-border/60 py-1"
    >
      <h4 class="px-2.5 pt-1 pb-0.5 text-xs text-muted-foreground">
        {{ t(`hiddenContent.group.${group.key}`) }}
      </h4>
      <div
        v-for="kind in group.kinds"
        :key="kind"
        class="flex items-center gap-3 px-2.5 py-1"
      >
        <span class="min-w-0 flex-1 truncate">{{ t(`common.contentKind.${kind}`) }}</span>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          :model-value="choiceOf(kind)"
          :aria-label="t(`common.contentKind.${kind}`)"
          @update:model-value="(value) => setKind(kind, value)"
        >
          <ToggleGroupItem
            v-for="choice in CHOICES"
            :key="choice"
            :value="choice"
            :title="t(`hiddenContent.choiceHint.${choice}`)"
            class="h-6 px-2 text-xs"
          >
            {{ t(`hiddenContent.choice.${choice}`) }}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </section>

    <p class="border-t border-border/60 px-2.5 py-2 text-xs text-muted-foreground">
      {{ t("hiddenContent.alwaysRemoved", { kinds: alwaysRemoved }) }}
    </p>
  </div>
</template>
