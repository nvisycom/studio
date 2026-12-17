<script setup lang="ts">
import type {
	HiddenContentPolicy,
	WorkspacePolicySummary,
} from "@nvisy/sdk/datatypes";
import {
	Check,
	ChevronDown,
	EyeOff,
	Globe,
	Languages,
	Loader2,
	Play,
	ShieldCheck,
} from "@lucide/vue";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#console/components/ui/dropdown-menu";
import ScopeChip from "./ScopeChip.vue";
import { EmptyState, HiddenContentPicker } from "#console/components/shared";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#console/components/ui/popover";
import {
	keptKindCount,
	reviewsRemovals,
	sharedChoice,
} from "#console/utils/hidden-content";
import type { StudioDetectionPhase } from "#console/composables/studio/useStudioDetection";
import LabelChecklist from "./LabelChecklist.vue";
import { Button } from "#console/components/ui/button";
import { Checkbox } from "#console/components/ui/checkbox";
import {
	COUNTRY_CODES,
	LANGUAGE_TAGS,
	languageName,
	regionName,
} from "#console/utils/locales";

/**
 * The "New detection" form: one source drives a run, chosen from two peers —
 * built-in **labels** (minting a derived policy, the no-setup path) or existing
 * **policies**. The optional per-run **scope** (jurisdictions + languages)
 * and what becomes of the document's **hidden content** apply to whichever
 * source is chosen and sit on top as chips. The
 * list's header switches the source and counts what's picked; the footer sums
 * up the run beside its button. Running empties into the Audit tab with the
 * fresh result.
 */
const { t, locale } = useI18n();
const { currentWorkspaceIsLocal } = useWorkspaces();

const props = defineProps<{
	policies: WorkspacePolicySummary[] | undefined;
	phase: StudioDetectionPhase;
	canRun: boolean;
	/** Whether the run's hidden-content policy departs from the workspace's. */
	hiddenContentChanged: boolean;
}>();

const source = defineModel<"labels" | "policies">("source", {
	default: "labels",
});
const labels = defineModel<string[]>("labels", { default: () => [] });
const policyIds = defineModel<string[]>("policyIds", { default: () => [] });
const countries = defineModel<string[]>("countries", { default: () => [] });
const languages = defineModel<string[]>("languages", { default: () => [] });
const hiddenContent = defineModel<HiddenContentPolicy>("hiddenContent", {
	required: true,
});

// The hidden-content choice in a few words: what becomes of every kind when
// they share it, else how many are kept and what becomes of the rest.
const hiddenText = computed(() => {
	const policy = hiddenContent.value;
	const removal = reviewsRemovals(policy) ? "review" : "remove";
	switch (sharedChoice(policy)) {
		case "keep":
			return t("hiddenContent.summary.keep");
		case "remove":
			return t(`hiddenContent.summary.${removal}`);
		default:
			return t(`hiddenContent.summary.kept.${removal}`, {
				n: keptKindCount(policy),
			});
	}
});

defineEmits<{ run: [] }>();

// A labels run is expanded into a policy by the server, so a local workspace
// (on-device engine) only runs existing policies and shows no source toggle.
const sources = computed(() =>
	currentWorkspaceIsLocal.value
		? (["policies"] as const)
		: (["labels", "policies"] as const),
);

const countryOptions = computed(() =>
	COUNTRY_CODES.map((value) => ({
		value,
		label: regionName(value, locale.value) ?? value,
	})),
);
const languageOptions = computed(() =>
	LANGUAGE_TAGS.map((value) => ({
		value,
		label: languageName(value, locale.value) ?? value,
	})),
);
const toCountryCode = (raw: string) => raw.trim().toUpperCase();
const toLanguageTag = (raw: string) => raw.trim().toLowerCase();

function togglePolicy(id: string, checked: boolean | "indeterminate") {
	policyIds.value =
		checked === true
			? [...policyIds.value, id]
			: policyIds.value.filter((v) => v !== id);
}

// Every catalogue label, for the "N of M" count and select-all.
const { sections } = useLabelOptions();
const allLabelIds = computed(() =>
	sections.value.flatMap((section) => section.items.map((item) => item.id)),
);
const allLabelsChosen = computed(
	() =>
		allLabelIds.value.length > 0 &&
		allLabelIds.value.every((id) => labels.value.includes(id)),
);
function toggleAllLabels() {
	labels.value = allLabelsChosen.value ? [] : [...allLabelIds.value];
}

const listCount = computed(() =>
	source.value === "labels"
		? t("studio.detections.countOf", {
				n: labels.value.length,
				total: allLabelIds.value.length,
			})
		: t("studio.detections.countOf", {
				n: policyIds.value.length,
				total: props.policies?.length ?? 0,
			}),
);

/** A scope's values as the summary words them, or "any …" when unset. */
function scopeText(values: string[], anyText: string): string {
	return listSummary(values) || anyText;
}

// The run in one line: what it looks for, where, and in which languages.
const summary = computed(() => {
	const what =
		source.value === "labels"
			? t("studio.detections.summary.labels", labels.value.length)
			: (() => {
					const names = (props.policies ?? [])
						.filter((p) => policyIds.value.includes(p.id))
						.map((p) => p.displayName);
					return (
						listSummary(names, 1) || t("studio.detections.summary.noPolicy")
					);
				})();
	return [
		what,
		scopeText(countries.value, t("studio.detections.summary.anyJurisdiction")),
		scopeText(languages.value, t("studio.detections.summary.anyLanguage")),
	].join(" · ");
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- Scope: two property chips, shared by both sources. -->
    <div class="flex shrink-0 flex-wrap gap-1.5 border-b border-border/60 px-2.5 py-2.5">
      <ScopeChip
        v-model="countries"
        :icon="Globe"
        :any-label="t('studio.detections.scope.anyJurisdiction')"
        :label="t('studio.detections.jurisdictions')"
        :clear-label="t('studio.detections.scope.clearJurisdictions')"
        :options="countryOptions"
        :normalize="toCountryCode"
        :placeholder="t('studio.detections.scope.countriesPlaceholder')"
      />
      <ScopeChip
        v-model="languages"
        :icon="Languages"
        :any-label="t('studio.detections.scope.anyLanguage')"
        :label="t('studio.detections.languages')"
        :clear-label="t('studio.detections.scope.clearLanguages')"
        :options="languageOptions"
        :normalize="toLanguageTag"
        :placeholder="t('studio.detections.scope.languagesPlaceholder')"
      />
      <Popover>
        <PopoverTrigger as-child>
          <button
            type="button"
            class="flex h-[1.625rem] max-w-full items-center gap-1.5 rounded-md border border-border px-2 text-xs hover:bg-muted/60 data-[state=open]:border-ring"
            :class="hiddenContentChanged ? 'text-foreground' : 'text-muted-foreground'"
            :aria-label="t('hiddenContent.title')"
          >
            <EyeOff :size="13" class="shrink-0 text-muted-foreground" />
            <span class="truncate">{{ hiddenText }}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" class="max-h-[70vh] w-[22rem] overflow-y-auto p-0">
          <HiddenContentPicker v-model="hiddenContent" />
        </PopoverContent>
      </Popover>
    </div>

    <!-- The list's header: which source it lists (a menu when there's a
         choice), how much is picked, and select-all for labels. -->
    <div class="flex h-9 shrink-0 items-center gap-2 border-b border-border/60 px-3 text-[13px]">
      <DropdownMenu v-if="sources.length > 1">
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            class="-ml-1.5 flex h-[1.625rem] items-center gap-1 rounded-md px-1.5 font-medium text-foreground hover:bg-muted/60 data-[state=open]:bg-muted/60"
            :aria-label="t('studio.detections.source.label')"
          >
            {{ t(`studio.detections.source.${source}`) }}
            <ChevronDown :size="12" class="text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-40">
          <DropdownMenuItem
            v-for="option in sources"
            :key="option"
            class="gap-2"
            @select="source = option"
          >
            <span class="flex-1">{{ t(`studio.detections.source.${option}`) }}</span>
            <Check v-if="source === option" :size="14" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <span v-else class="font-medium text-foreground">
        {{ t(`studio.detections.source.${source}`) }}
      </span>
      <span class="ml-auto text-xs text-muted-foreground tabular-nums">{{ listCount }}</span>
      <button
        v-if="source === 'labels' && allLabelIds.length"
        type="button"
        class="h-6 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground"
        @click="toggleAllLabels"
      >
        {{
          allLabelsChosen
            ? t("studio.detections.selectNone")
            : t("studio.detections.selectAll")
        }}
      </button>
    </div>

    <!-- The list: the part whose height varies by source. A flex column so an
         empty state can fill and center vertically. -->
    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto p-1">
      <LabelChecklist v-if="source === 'labels'" v-model="labels" />
      <div
        v-else
        class="flex flex-1 flex-col"
        :class="props.policies?.length ? 'gap-px' : ''"
      >
        <template v-if="props.policies?.length">
          <label
            v-for="p in props.policies"
            :key="p.id"
            class="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50"
          >
            <Checkbox
              class="mt-0.5 shrink-0"
              :model-value="policyIds.includes(p.id)"
              @update:model-value="(v) => togglePolicy(p.id, v)"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-[13px] font-medium">{{ p.displayName }}</span>
              <span
                v-if="p.description"
                class="mt-0.5 line-clamp-2 text-xs text-muted-foreground"
              >
                {{ p.description }}
              </span>
            </span>
          </label>
        </template>
        <EmptyState
          v-else
          compact
          :icon="ShieldCheck"
          :title="t('studio.detections.emptyPolicies.title')"
          :description="t('studio.detections.emptyPolicies.description')"
        />
      </div>
    </div>

    <!-- The run in one line, beside its button. -->
    <div class="flex shrink-0 items-center gap-3 border-t border-border/60 px-3 py-2.5">
      <span class="min-w-0 truncate text-xs text-muted-foreground" :title="summary">
        {{ summary }}
      </span>
      <Button
        size="sm"
        class="ml-auto h-8 shrink-0 gap-1.5 px-3 text-xs"
        :disabled="!canRun"
        @click="$emit('run')"
      >
        <Loader2 v-if="phase === 'running'" :size="14" class="animate-spin" />
        <Play v-else :size="14" />
        {{ t("studio.detections.runDetection") }}
      </Button>
    </div>
  </div>
</template>
