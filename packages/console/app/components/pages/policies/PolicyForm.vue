<script setup lang="ts">
import type {
	CreateWorkspacePolicy,
	WorkspacePolicy,
	UpdateWorkspacePolicy,
} from "@nvisy/sdk/datatypes";
import type {
	EditableRule,
	EditablePredicate,
	EditablePredicatedRule,
	EditableTableRule,
	EditableAction,
	EditableScope,
	PredicateKind,
	Modality,
} from "#console/utils/policies";
import {
	buildCreatePolicy,
	buildDefinition,
	csvToList,
	rulesFromDefinition,
	fallbackFromDefinition,
	scopesFromDefinition,
	actionValid,
	keepsMatches,
	predicateComplete,
	predicateScopes,
	renameScopeIn,
	MODALITIES,
} from "#console/utils/policies";
import { LabelPicker, LabelSelect, TagInput } from "#console/components/label";
import {
	ChevronDown,
	CircleAlert,
	ChevronUp,
	ListOrdered,
	Plus,
	Trash2,
	X,
} from "@lucide/vue";
import { EmptyState } from "#console/components/shared";
import { Input } from "#console/components/ui/input";
import { Button } from "#console/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#console/components/ui/dropdown-menu";
import ConfidenceInput from "./ConfidenceInput.vue";
import ModalityActionEditor from "./ModalityActionEditor.vue";
import VocabularyRow from "./VocabularyRow.vue";
import VocabularySection from "./VocabularySection.vue";

const { t } = useI18n();
const formatConfidence = useConfidenceFormat();

const props = withDefaults(
	defineProps<{
		policy?: WorkspacePolicy | null;
		/** Which half of the policy to show: its rules, or the names they use. */
		tab?: "rules" | "vocabulary";
		/** Read, not edit: every field locked; the rules can still be opened. */
		readonly?: boolean;
		/** Saves an edit; resolves whether it saved. */
		save?: (id: string, updates: UpdateWorkspacePolicy) => Promise<boolean>;
	}>(),
	{ policy: null, tab: "rules", readonly: false },
);

const emit = defineEmits<{
	create: [policy: CreateWorkspacePolicy];
}>();

const isEdit = computed(() => !!props.policy);

// Predicate conditions the editor offers.
const PREDICATE_KINDS: PredicateKind[] = [
	"confidence",
	"label_in_scope",
	"label_one_of",
	"tag_one_of",
	"co_ref",
];

// The modalities an action redacts: those with an operator that isn't keep.
function redactedModalities(action: EditableAction): Modality[] {
	return MODALITIES.filter((m) => {
		const op = action.modalities?.[m];
		return op && !keepsMatches(op, m);
	});
}
// "text and images", for a summary.
function modalityList(modalities: Modality[]): string {
	return modalities
		.map((m) => t(`policies.editor.summary.modality.${m}`))
		.join(t("policies.editor.summary.and"));
}

const displayName = ref("");
const description = ref("");
const rules = ref<EditableRule[]>([]);
// The fallback always exists in the editor; with nothing set it saves as none,
// unless the stored policy had an empty one: that one stops the policy chain
// too, so it's kept.
const fallback = ref<EditableAction>({ modalities: {} });
const keepsEmptyFallback = ref(false);
const hasFallback = computed(
	() =>
		keepsEmptyFallback.value ||
		Object.keys(fallback.value.modalities ?? {}).length > 0,
);
const scopes = ref<EditableScope[]>([]);

// What the rules tab has open on the right: a rule (by key) or the fallback.
const selected = ref<string>("fallback");
const selectedRule = computed(() =>
	rules.value.find((r) => r.key === selected.value),
);
const selectedIndex = computed(() =>
	rules.value.findIndex((r) => r.key === selected.value),
);

// The named scopes a `label_in_scope` condition can reference, deduped.
const scopeNames = computed(() => [
	...new Set(scopes.value.map((s) => s.name.trim()).filter(Boolean)),
]);

// Label scopes
function addScope() {
	scopes.value = [
		...scopes.value,
		{ key: crypto.randomUUID(), name: "", labels: [] },
	];
}
// Every `label in scope` condition naming `from`, so a scope's removal or
// rename reaches the rules that use it. A rename reaches the conditions the
// editor can't show too; a removal leaves those, and the rule then says so.
function retargetScope(from: string, to: string) {
	if (!from) return;
	for (const rule of rules.value) {
		if (rule.kind !== "predicated") continue;
		for (const p of rule.predicates)
			if (p.kind === "label_in_scope" && (p.values ?? "").trim() === from)
				p.values = to;
		if (to) rule.hidden = rule.hidden.map((p) => renameScopeIn(p, from, to));
	}
}
function removeScope(key: string) {
	const removed = scopes.value.find((s) => s.key === key);
	scopes.value = scopes.value.filter((s) => s.key !== key);
	if (!removed) return;
	const name = scopeName(removed);
	committedScopeNames.delete(key);
	// A condition left pointing nowhere asks for a scope again.
	if (!scopeNames.value.includes(name)) retargetScope(name, "");
}
// Each scope's name as its rules refer to it: the last non-empty name it had
// when its field lost focus. A rename moves the rules once it's done (on blur),
// not through every name typed on the way, which could match another scope's
// for a moment; a field cleared and left keeps the old name, so the next name
// typed still renames from it.
const committedScopeNames = new Map<string, string>();
function scopeName(scope: EditableScope): string {
	return committedScopeNames.get(scope.key) ?? scope.name.trim();
}
function startRename(scope: EditableScope) {
	if (!committedScopeNames.has(scope.key))
		committedScopeNames.set(scope.key, scope.name.trim());
}
function finishRename(scope: EditableScope) {
	const before = scopeName(scope);
	const after = scope.name.trim();
	if (!after || before === after) return;
	committedScopeNames.set(scope.key, after);
	// Only while no other scope still answers to the old name.
	if (!scopeNames.value.includes(before)) retargetScope(before, after);
}

function defaultAction(): EditableAction {
	return { modalities: { text: { textKind: "remove" } } };
}

function newPredicatedRule(): EditablePredicatedRule {
	return {
		kind: "predicated",
		key: crypto.randomUUID(),
		id: crypto.randomUUID(),
		name: "",
		predicates: [{ kind: "confidence", min: 0.5 }],
		hidden: [],
		action: defaultAction(),
	};
}
function newTableRule(): EditableTableRule {
	return {
		kind: "table",
		key: crypto.randomUUID(),
		id: crypto.randomUUID(),
		name: "",
		entries: [{ key: crypto.randomUUID(), label: "", action: defaultAction() }],
	};
}

function addRule(kind: EditableRule["kind"] = "predicated") {
	const rule = kind === "table" ? newTableRule() : newPredicatedRule();
	rules.value = [...rules.value, rule];
	selected.value = rule.key;
}
function removeRule(key: string) {
	const index = rules.value.findIndex((r) => r.key === key);
	rules.value = rules.value.filter((r) => r.key !== key);
	// Open the rule that took its place, else the one before, else the fallback.
	const next = rules.value[index] ?? rules.value[index - 1];
	selected.value = next?.key ?? "fallback";
}
// Rules evaluate top-to-bottom (first match wins), so order is meaningful.
function moveRule(index: number, delta: number) {
	const target = index + delta;
	if (target < 0 || target >= rules.value.length) return;
	const next = [...rules.value];
	const moved = next[index];
	if (!moved) return;
	next.splice(index, 1);
	next.splice(target, 0, moved);
	rules.value = next;
}
// Predicated-rule conditions
function addPredicate(rule: EditablePredicatedRule) {
	rule.predicates.push({ kind: "label_in_scope", values: "" });
}
function removePredicate(rule: EditablePredicatedRule, index: number) {
	rule.predicates.splice(index, 1);
}
// Table-rule entries
function addEntry(rule: EditableTableRule) {
	rule.entries.push({
		key: crypto.randomUUID(),
		label: "",
		action: defaultAction(),
	});
}
function removeEntry(rule: EditableTableRule, key: string) {
	rule.entries = rule.entries.filter((e) => e.key !== key);
}

// Validation: why each condition, entry or rule can't be saved yet, or null.
function conditionProblem(p: EditablePredicate): string | null {
	if (p.kind === "label_in_scope")
		return scopeNames.value.includes((p.values ?? "").trim())
			? null
			: t("policies.editor.invalid.scope");
	if (predicateComplete(p)) return null;
	return p.kind === "confidence"
		? t("policies.editor.invalid.confidence")
		: t("policies.editor.invalid.values");
}
function ruleProblem(rule: EditableRule): string | null {
	if (!rule.name.trim()) return t("policies.editor.invalid.ruleName");
	if (rule.kind === "table")
		return rule.entries.length === 0
			? t("policies.editor.invalid.noEntries")
			: rule.entries.some((e) => !e.label.trim())
				? t("policies.editor.invalid.entryLabel")
				: rule.entries.some((e) => !actionValid(e.action))
					? t("policies.editor.invalid.settings")
					: null;
	if (rule.predicates.some((p) => conditionProblem(p)))
		return t("policies.editor.invalid.conditions");
	if (!actionValid(rule.action)) return t("policies.editor.invalid.settings");
	return rule.hidden
		.flatMap(predicateScopes)
		.some((scope) => !scopeNames.value.includes(scope))
		? t("policies.editor.invalid.hiddenScope")
		: null;
}
const metaValid = computed(() => displayName.value.trim().length >= 3);
const definitionValid = computed(() => {
	// Rules are optional, but the policy has to do something: a rule or a
	// fallback. A scope carrying labels needs a name, or the save would drop it.
	const doesSomething = rules.value.length > 0 || hasFallback.value;
	if (!actionValid(fallback.value)) return false;
	const scopesNamed = scopes.value.every(
		(s) => s.labels.length === 0 || s.name.trim().length > 0,
	);
	return (
		doesSomething && scopesNamed && rules.value.every((r) => !ruleProblem(r))
	);
});
const isValid = computed(() => metaValid.value && definitionValid.value);

// Snapshots of the loaded policy, so editing knows what changed.
const metaBaseline = ref("");
const definitionBaseline = ref("");

function currentInput() {
	return {
		displayName: displayName.value,
		description: description.value,
		rules: rules.value,
		fallback: hasFallback.value ? fallback.value : null,
		scopes: scopes.value,
	};
}
function metaSnapshot(): string {
	return JSON.stringify({
		displayName: displayName.value.trim(),
		description: description.value.trim(),
	});
}
function definitionSnapshot(): string {
	// The editor state, with its local-only keys left out. Rule ids are in, so
	// reordering two rules with the same content is a change.
	return JSON.stringify({
		rules: rules.value.map((r) =>
			r.kind === "table"
				? {
						kind: "table",
						id: r.id,
						name: r.name.trim(),
						description: r.description?.trim() ?? "",
						entries: r.entries.map((e) => ({
							label: e.label.trim(),
							action: e.action,
						})),
					}
				: {
						kind: "predicated",
						id: r.id,
						name: r.name.trim(),
						description: r.description?.trim() ?? "",
						predicates: r.predicates,
						hidden: r.hidden,
						action: r.action,
					},
		),
		fallback: hasFallback.value ? fallback.value : null,
		scopes: scopes.value.map((s) => ({
			name: s.name.trim(),
			description: s.description?.trim() ?? "",
			labels: [...s.labels].sort(),
		})),
	});
}

const hasMetaChanges = computed(() => metaSnapshot() !== metaBaseline.value);
const hasDefinitionChanges = computed(
	() => definitionSnapshot() !== definitionBaseline.value,
);
const hasChanges = computed(
	() => hasMetaChanges.value || hasDefinitionChanges.value,
);

// Why the loaded policy's definition can't be edited here, or `null`.
const unreadable = ref<string | null>(null);

// Whether saving can go ahead: valid, and (editing) actually changed.
const canSubmit = computed(
	() =>
		!unreadable.value && isValid.value && (!isEdit.value || hasChanges.value),
);

// Populate from the policy prop (edit) or start fresh (create).
function populate(policy: WorkspacePolicy | null) {
	if (policy) {
		displayName.value = policy.displayName;
		description.value = policy.description ?? "";
		// A definition the editor can't carry (an operator kind it doesn't
		// know) is shown as such, never as an empty policy a save would write
		// over.
		try {
			const { definition } = policy;
			rules.value = rulesFromDefinition(definition);
			fallback.value = fallbackFromDefinition(definition) ?? {
				modalities: {},
			};
			keepsEmptyFallback.value =
				!!definition.fallback && Object.keys(definition.fallback).length === 0;
			scopes.value = scopesFromDefinition(definition);
			unreadable.value = null;
		} catch (err) {
			unreadable.value = getErrorMessage(err, "");
		}
	} else {
		displayName.value = "";
		description.value = "";
		rules.value = [];
		fallback.value = { modalities: {} };
		keepsEmptyFallback.value = false;
		scopes.value = [];
		unreadable.value = null;
	}
	// The scopes are new (fresh keys), so no rename is under way.
	committedScopeNames.clear();
	selected.value = rules.value[0]?.key ?? "fallback";
	// Capture baselines after populating, so change tracking starts clean.
	nextTick(() => {
		metaBaseline.value = metaSnapshot();
		definitionBaseline.value = definitionSnapshot();
	});
}
// Load a different policy at once. A newer save of the same one reloads only
// while there's nothing unsaved, staying on what was open; a refetch of the same
// save changes nothing.
watch(
	() => props.policy,
	(policy, previous) => {
		if (!policy || policy.id !== previous?.id) return populate(policy ?? null);
		if (policy.updatedAt === previous.updatedAt || hasChanges.value) return;
		const open = selected.value;
		const index = rules.value.findIndex((r) => r.key === open);
		populate(policy);
		if (open === "fallback") selected.value = "fallback";
		else if (index >= 0)
			selected.value =
				rules.value[Math.min(index, rules.value.length - 1)]?.key ?? "fallback";
	},
	{ immediate: true },
);

/** Throw away every edit, back to what was loaded. */
function reset() {
	populate(props.policy);
}

// Create: one submit sends the whole policy.
function submitCreate() {
	if (!isValid.value) return;
	emit("create", buildCreatePolicy(currentInput()));
}

// Edit: one save sends what changed, the name and description, the definition,
// or both. Once it saves, what was sent becomes the baseline, so the button
// disables again and edits made meanwhile still count as changes. A failed save
// leaves the edits unsaved, to retry.
async function saveEdit() {
	if (!props.policy || !props.save || !isValid.value || !hasChanges.value)
		return;
	const updates: UpdateWorkspacePolicy = {};
	if (hasMetaChanges.value) {
		updates.displayName = displayName.value.trim();
		// An empty description clears it.
		updates.description = description.value.trim();
	}
	if (hasDefinitionChanges.value) {
		updates.definition = buildDefinition(currentInput());
	}
	const sentMeta = metaSnapshot();
	const sentDefinition = definitionSnapshot();
	if (!(await props.save(props.policy.id, updates))) return;
	metaBaseline.value = sentMeta;
	definitionBaseline.value = sentDefinition;
	// The saved policy is the baseline now: an empty fallback is kept from here
	// on only if one was just saved.
	if (updates.definition) {
		const saved = updates.definition.fallback;
		keepsEmptyFallback.value = !!saved && Object.keys(saved).length === 0;
	}
}

// Saving lives in the page's header; it drives the form through these.
function submit() {
	if (isEdit.value) saveEdit();
	else submitCreate();
}
defineExpose({ submit, reset, canSubmit, hasChanges });

// One line on what a rule does, for its row in the list.
function ruleListSummary(rule: EditableRule): string {
	if (rule.kind === "table")
		return t("policies.editor.summary.table", rule.entries.length);
	return ruleSummary(rule);
}
// The same for the fallback.
const fallbackSummary = computed(() => {
	const mods = redactedModalities(fallback.value);
	if (!mods.length) return t("policies.editor.fallback.none");
	return t("policies.editor.fallback.summary", { list: modalityList(mods) });
});

// Plain-English summary of a predicated rule.
function ruleSummary(rule: EditablePredicatedRule): string {
	const conds = rule.predicates
		.map((p) => {
			if (p.kind === "confidence")
				return t("policies.editor.summary.confidence", {
					min: formatConfidence(p.min ?? 0),
				});
			const values = csvToList(p.values).join(", ") || "…";
			if (p.kind === "label_one_of")
				return t("policies.editor.summary.label", { values });
			if (p.kind === "tag_one_of")
				return t("policies.editor.summary.tag", { values });
			if (p.kind === "label_in_scope")
				return t("policies.editor.summary.scope", { values });
			return t("policies.editor.summary.coref", { values });
		})
		.concat(
			rule.hidden.length
				? [t("policies.editor.summary.hidden", rule.hidden.length)]
				: [],
		)
		.join(t("policies.editor.summary.and"));

	const mods = redactedModalities(rule.action);
	const action = mods.length
		? t("policies.editor.summary.redactModalities", {
				list: modalityList(mods),
			})
		: t("policies.editor.summary.keep");

	return t("policies.editor.summary.line", { conditions: conds, action });
}
</script>

<template>
  <EmptyState
    v-if="unreadable !== null"
    class="flex-1"
    :icon="CircleAlert"
    :title="t('policies.editor.unreadable')"
    :description="unreadable || undefined"
  />
  <!-- RULES: the ordered list on the left, the one being edited on the right. -->
  <!-- Side by side when there's room, each pane scrolling on its own; when
       not, each takes a full line and the two scroll as one. -->
  <div
    v-else-if="tab === 'rules'"
    class="@container flex min-h-0 flex-1 flex-wrap overflow-y-auto"
  >
    <aside
      class="flex w-full shrink-0 flex-col border-b border-border/60 @3xl:h-full @3xl:w-[340px] @3xl:overflow-y-auto @3xl:border-r @3xl:border-b-0"
    >
      <!-- Identity: the name as the title, the description under it. -->
      <fieldset :disabled="readonly" class="px-4 pt-5 pb-3.5">
        <label for="policy-name" class="sr-only">{{ t("policies.editor.nameLabel") }}</label>
        <input
          id="policy-name"
          v-model="displayName"
          :placeholder="t('policies.editor.namePlaceholder')"
          class="w-full bg-transparent text-[17px] font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground/60"
          required
        />
        <label for="policy-description" class="sr-only">{{
          t("policies.editor.descriptionLabel")
        }}</label>
        <textarea
          id="policy-description"
          v-model="description"
          rows="1"
          :placeholder="t('policies.editor.descriptionPlaceholder')"
          class="field-sizing-content mt-1 w-full resize-none bg-transparent text-[13px] text-muted-foreground outline-none placeholder:text-muted-foreground/60"
        />
      </fieldset>

      <div
        class="flex h-8 shrink-0 items-center border-y border-border/60 bg-muted/30 pr-1.5 pl-4 text-xs text-muted-foreground"
      >
        {{ t("policies.editor.firstMatchWins") }}
        <DropdownMenu v-if="!readonly">
          <DropdownMenuTrigger as-child>
            <Button
              variant="ghost"
              size="sm"
              class="ml-auto h-6 px-2 text-muted-foreground"
            >
              <Plus :size="13" />
              {{ t("policies.editor.addRule") }}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem @click="addRule('predicated')">
              {{ t("policies.editor.addPredicatedRule") }}
            </DropdownMenuItem>
            <DropdownMenuItem @click="addRule('table')">
              {{ t("policies.editor.addTableRule") }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <!-- The rules, in the order they run; each reads as what it does. -->
      <ol class="flex flex-col gap-0.5 p-1.5">
        <li v-for="(rule, ruleIndex) in rules" :key="rule.key">
          <button
            type="button"
            class="grid w-full grid-cols-[1.125rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 rounded-md px-2.5 py-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            :class="selected === rule.key ? 'bg-muted' : 'hover:bg-muted/50'"
            :aria-current="selected === rule.key ? 'true' : undefined"
            @click="selected = rule.key"
          >
            <span class="text-xs leading-[1.125rem] tabular-nums text-muted-foreground">
              {{ ruleIndex + 1 }}
            </span>
            <span class="flex min-w-0 items-center gap-1.5">
              <span
                class="truncate font-medium"
                :class="rule.name.trim() ? 'text-foreground' : 'text-muted-foreground'"
              >
                {{ rule.name.trim() || t("policies.editor.untitledRule") }}
              </span>
              <CircleAlert
                v-if="!readonly && ruleProblem(rule)"
                :size="13"
                class="shrink-0 text-destructive"
                :aria-label="ruleProblem(rule) ?? undefined"
              />
            </span>
            <span />
            <span class="line-clamp-2 text-xs text-muted-foreground">
              {{ ruleListSummary(rule) }}
            </span>
          </button>
        </li>
      </ol>

      <!-- What happens to everything no rule handled. -->
      <div class="mx-1.5 border-t border-dashed border-border/60 pt-1.5 pb-3">
        <button
          type="button"
          class="grid w-full grid-cols-[1.125rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 rounded-md px-2.5 py-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          :class="selected === 'fallback' ? 'bg-muted' : 'hover:bg-muted/50'"
          :aria-current="selected === 'fallback' ? 'true' : undefined"
          @click="selected = 'fallback'"
        >
          <span />
          <span class="flex min-w-0 items-center gap-1.5">
            <span class="font-medium text-foreground">{{ t("policies.editor.otherwise") }}</span>
            <CircleAlert
              v-if="!readonly && !actionValid(fallback)"
              :size="13"
              class="shrink-0 text-destructive"
              :aria-label="t('policies.editor.invalid.settings')"
            />
          </span>
          <span />
          <span class="line-clamp-2 text-xs text-muted-foreground">{{ fallbackSummary }}</span>
        </button>
      </div>
    </aside>

    <!-- The editor: locked when read-only, while the list stays usable. -->
    <fieldset
      :disabled="readonly"
      class="min-w-0 flex-1 basis-full @3xl:h-full @3xl:basis-0 @3xl:overflow-y-auto"
    >
      <!-- A rule -->
      <div v-if="selectedRule" :key="selectedRule.key" class="max-w-2xl px-5 pt-6 pb-12 @3xl:px-10">
        <div class="flex items-center gap-1">
          <span class="text-xs text-muted-foreground">
            {{ t("policies.editor.ruleNumber", { n: selectedIndex + 1 }) }}
          </span>
          <div v-if="!readonly" class="ml-auto flex items-center">
            <Button
              variant="ghost"
              size="icon-sm"
              class="text-muted-foreground disabled:opacity-30"
              :disabled="selectedIndex === 0"
              :aria-label="t('policies.editor.moveUp')"
              @click="moveRule(selectedIndex, -1)"
            >
              <ChevronUp :size="14" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              class="text-muted-foreground disabled:opacity-30"
              :disabled="selectedIndex === rules.length - 1"
              :aria-label="t('policies.editor.moveDown')"
              @click="moveRule(selectedIndex, 1)"
            >
              <ChevronDown :size="14" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              class="text-muted-foreground hover:text-destructive"
              :aria-label="t('policies.editor.removeRule')"
              @click="removeRule(selectedRule.key)"
            >
              <Trash2 :size="14" />
            </Button>
          </div>
        </div>
        <label :for="`rule-name-${selectedRule.key}`" class="sr-only">
          {{ t("policies.editor.ruleNamePlaceholder") }}
        </label>
        <input
          :id="`rule-name-${selectedRule.key}`"
          v-model="selectedRule.name"
          :placeholder="t('policies.editor.ruleNamePlaceholder')"
          :aria-invalid="!selectedRule.name.trim() || undefined"
          class="mt-1 w-full bg-transparent text-xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground/60"
        />
        <p v-if="!readonly && !selectedRule.name.trim()" class="mt-0.5 text-xs text-destructive">
          {{ t("policies.editor.invalid.ruleName") }}
        </p>

        <!-- Conditional rule: when all of these hold, then this. -->
        <template v-if="selectedRule.kind === 'predicated'">
          <h3 class="mt-7 mb-2 text-[13px] font-medium">
            {{ t("policies.editor.whenAll") }}
          </h3>
          <div class="divide-y divide-border/60 rounded-lg border border-border/60">
            <div
              v-for="(pred, i) in selectedRule.predicates"
              :key="i"
              class="py-1.5 pr-1.5 pl-2"
            >
              <div class="flex min-h-8 items-center gap-2">
                <Select v-model="pred.kind">
                  <SelectTrigger class="w-44 shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem v-for="k in PREDICATE_KINDS" :key="k" :value="k">
                      {{ t(`policies.editor.predicate.${k}`) }}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <ConfidenceInput
                  v-if="pred.kind === 'confidence'"
                  v-model="pred.min"
                  :label="t('policies.editor.predicate.confidence')"
                />
                <Select
                  v-else-if="pred.kind === 'label_in_scope'"
                  v-model="pred.values"
                >
                  <SelectTrigger class="flex-1">
                    <SelectValue
                      :placeholder="t('policies.editor.valuesPlaceholder.label_in_scope')"
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem v-for="name in scopeNames" :key="name" :value="name">
                      {{ name }}
                    </SelectItem>
                    <p
                      v-if="!scopeNames.length"
                      class="px-2 py-1.5 text-[13px] text-muted-foreground"
                    >
                      {{ t("policies.editor.predicate.scopeEmpty") }}
                    </p>
                  </SelectContent>
                </Select>
                <div v-else-if="pred.kind === 'label_one_of'" class="min-w-0 flex-1">
                  <LabelPicker
                    :model-value="csvToList(pred.values)"
                    :readonly="readonly"
                    :placeholder="t('policies.editor.valuesPlaceholder.label_one_of')"
                    borderless
                    @update:model-value="pred.values = $event.join(', ')"
                  />
                </div>
                <TagInput
                  v-else-if="pred.kind === 'tag_one_of'"
                  v-model="pred.values"
                  :readonly="readonly"
                  :placeholder="t('policies.editor.valuesPlaceholder.tag_one_of')"
                  class="flex-1"
                />
                <Input
                  v-else
                  v-model="pred.values"
                  :placeholder="t('policies.editor.valuesPlaceholder.co_ref')"
                  class="flex-1 font-mono"
                />
                <span class="flex-1" />
                <Button
                  v-if="!readonly"
                  variant="ghost"
                  size="icon"
                  class="shrink-0 text-muted-foreground"
                  :disabled="selectedRule.predicates.length + selectedRule.hidden.length <= 1"
                  :aria-label="t('common.remove')"
                  @click="removePredicate(selectedRule, i)"
                >
                  <X :size="14" />
                </Button>
              </div>
              <p
                v-if="!readonly && conditionProblem(pred)"
                class="mt-1 pl-1 text-xs text-destructive"
              >
                {{ conditionProblem(pred) }}
              </p>
            </div>
            <!-- Conditions the editor can't show, kept as they are. -->
            <p
              v-if="selectedRule.hidden.length"
              class="flex min-h-11 items-center px-3 text-[13px] text-muted-foreground"
            >
              {{ t("policies.editor.hiddenConditions", selectedRule.hidden.length) }}
            </p>
          </div>
          <Button
            v-if="!readonly"
            variant="ghost"
            size="sm"
            class="mt-1.5 -ml-2 text-muted-foreground"
            @click="addPredicate(selectedRule)"
          >
            <Plus :size="14" />
            {{ t("policies.editor.addCondition") }}
          </Button>

          <h3 class="mt-6 mb-2 text-[13px] font-medium">
            {{ t("policies.editor.then") }}
          </h3>
          <ModalityActionEditor
            :action="selectedRule.action"
            required
            :readonly="readonly"
            class="rounded-lg border border-border/60"
          />
          <p
            v-if="!readonly && !actionValid(selectedRule.action)"
            class="mt-2 text-xs text-destructive"
          >
            {{ t("policies.editor.invalid.settings") }}
          </p>
        </template>

        <!-- Label table: each label its own action. -->
        <template v-else>
          <h3 class="mt-7 text-[13px] font-medium">
            {{ t("policies.editor.table.title") }}
          </h3>
          <p class="mt-0.5 mb-2 text-[13px] text-muted-foreground">
            {{ t("policies.editor.table.hint") }}
          </p>
          <div class="space-y-3">
            <div
              v-for="entry in selectedRule.entries"
              :key="entry.key"
              class="overflow-hidden rounded-lg border border-border/60"
            >
              <div class="flex items-center gap-2 border-b border-border/60 bg-muted/30 py-1.5 pr-1.5 pl-2">
                <div class="min-w-0 flex-1">
                  <LabelSelect
                    v-model="entry.label"
                    :placeholder="t('policies.editor.table.labelPlaceholder')"
                  />
                </div>
                <Button
                  v-if="!readonly"
                  variant="ghost"
                  size="icon"
                  class="shrink-0 text-muted-foreground hover:text-destructive"
                  :aria-label="t('policies.editor.table.removeEntry')"
                  @click="removeEntry(selectedRule, entry.key)"
                >
                  <Trash2 :size="14" />
                </Button>
              </div>
              <p
                v-if="!readonly && !entry.label.trim()"
                class="border-b border-border/60 px-3 py-1.5 text-xs text-destructive"
              >
                {{ t("policies.editor.invalid.entryLabel") }}
              </p>
              <ModalityActionEditor :action="entry.action" required :readonly="readonly" />
              <p
                v-if="!readonly && !actionValid(entry.action)"
                class="mt-2 text-xs text-destructive"
              >
                {{ t("policies.editor.invalid.settings") }}
              </p>
            </div>
          </div>
          <p
            v-if="!readonly && !selectedRule.entries.length"
            class="text-xs text-destructive"
          >
            {{ t("policies.editor.invalid.noEntries") }}
          </p>
          <Button
            v-if="!readonly"
            variant="ghost"
            size="sm"
            class="mt-1.5 -ml-2 text-muted-foreground"
            @click="addEntry(selectedRule)"
          >
            <Plus :size="14" />
            {{ t("policies.editor.table.addEntry") }}
          </Button>
        </template>
      </div>

      <!-- The fallback -->
      <div v-else-if="selected === 'fallback'" class="max-w-2xl px-5 pt-6 pb-12 @3xl:px-10">
        <h2 class="text-xl font-semibold tracking-tight text-foreground">
          {{ t("policies.editor.otherwise") }}
        </h2>
        <p class="mt-1 text-[13px] text-muted-foreground">
          {{ t("policies.editor.otherwiseHint") }}
        </p>
        <h3 class="mt-7 mb-2 text-[13px] font-medium">
          {{ t("policies.editor.then") }}
        </h3>
        <ModalityActionEditor
          :action="fallback"
          :readonly="readonly"
          class="rounded-lg border border-border/60"
        />
        <p
          v-if="!readonly && !actionValid(fallback)"
          class="mt-2 text-xs text-destructive"
        >
          {{ t("policies.editor.invalid.settings") }}
        </p>

        <EmptyState
          v-if="!rules.length && !readonly"
          compact
          class="mt-10 rounded-lg border border-dashed border-border/60"
          :icon="ListOrdered"
          :title="t('policies.editor.noRules')"
        >
          <Button variant="outline" size="sm" @click="addRule('predicated')">
            <Plus :size="14" />
            {{ t("policies.editor.addPredicatedRule") }}
          </Button>
          <Button variant="outline" size="sm" @click="addRule('table')">
            <Plus :size="14" />
            {{ t("policies.editor.addTableRule") }}
          </Button>
        </EmptyState>
      </div>
    </fieldset>
  </div>

  <!-- VOCABULARY: the names the rules can use. -->
  <fieldset v-else :disabled="readonly" class="min-h-0 flex-1 overflow-y-auto">
    <div class="mx-auto flex max-w-3xl flex-col gap-9 px-10 pt-8 pb-12">
      <VocabularySection
        :title="t('policies.editor.scopes.label')"
        :count="scopes.length"
        :hint="t('policies.editor.scopes.hint')"
        :add-label="t('policies.editor.scopes.add')"
        :readonly="readonly"
        @add="addScope"
      >
        <VocabularyRow
          v-for="scope in scopes"
          :key="scope.key"
          :readonly="readonly"
          @remove="removeScope(scope.key)"
        >
          <Input
            :model-value="scope.name"
            :placeholder="t('policies.editor.scopes.namePlaceholder')"
            :aria-label="t('policies.editor.scopes.label')"
            :aria-invalid="
              scope.labels.length > 0 && !scope.name.trim() ? 'true' : undefined
            "
            class="w-44 shrink-0 font-mono"
            @update:model-value="scope.name = String($event)"
            @focus="startRename(scope)"
            @blur="finishRename(scope)"
          />
          <div class="min-w-0 flex-1">
            <LabelPicker v-model="scope.labels" borderless :readonly="readonly" />
          </div>
        </VocabularyRow>
      </VocabularySection>
    </div>
  </fieldset>
</template>
