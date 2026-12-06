<script setup lang="ts">
import type {
	CreateWorkspacePolicy,
	WorkspacePolicy,
	UpdateWorkspacePolicy,
} from "@nvisy/sdk/datatypes";
import type {
	EditableRule,
	EditablePredicatedRule,
	EditableTableRule,
	EditableAction,
	EditableLabel,
	EditableScope,
	EditableMatcher,
	PredicateKind,
	Modality,
} from "#console/utils/policies";
import {
	buildCreatePolicy,
	buildDefinition,
	rulesFromDefinition,
	fallbackFromDefinition,
	labelsFromDefinition,
	scopesFromDefinition,
	matchersFromDefinition,
	keepsMatches,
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

// Predicate conditions the editor offers. `label_in_scope` covers matching by a
// named label set, so a raw label-list condition isn't offered.
const PREDICATE_KINDS: PredicateKind[] = [
	"confidence",
	"tag_one_of",
	"label_in_scope",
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
// The fallback always exists in the editor; with nothing set it saves as none.
const fallback = ref<EditableAction>({ modalities: {} });
const hasFallback = computed(
	() => Object.keys(fallback.value.modalities ?? {}).length > 0,
);
const labels = ref<EditableLabel[]>([]);
const scopes = ref<EditableScope[]>([]);
const matchers = ref<EditableMatcher[]>([]);

// What the rules tab has open on the right: a rule (by key) or the fallback.
const selected = ref<string>("fallback");
const selectedRule = computed(() =>
	rules.value.find((r) => r.key === selected.value),
);
const selectedIndex = computed(() =>
	rules.value.findIndex((r) => r.key === selected.value),
);

// The policy's own custom labels, offered inside each scope's picker under a
// "Custom" group so a scope can cover them alongside catalogue labels.
const customLabelOptions = computed(() =>
	labels.value
		.filter((l) => l.name.trim())
		.map((l) => ({ id: l.id, name: l.name.trim() })),
);

// The named scopes a `label_in_scope` condition can reference, deduped.
const scopeNames = computed(() => [
	...new Set(scopes.value.map((s) => s.name.trim()).filter(Boolean)),
]);

// Custom labels
function addLabel() {
	labels.value = [
		...labels.value,
		{
			key: crypto.randomUUID(),
			id: crypto.randomUUID(),
			locale: "en",
			name: "",
			tags: "",
			localizations: {},
		},
	];
}
function removeLabel(key: string) {
	// Also drop the label's id wherever a scope or table rule referenced it, so
	// a saved definition never points at a custom label that no longer exists.
	const removed = labels.value.find((l) => l.key === key);
	labels.value = labels.value.filter((l) => l.key !== key);
	if (!removed) return;
	for (const scope of scopes.value) {
		scope.labels = scope.labels.filter((id) => id !== removed.id);
	}
	for (const rule of rules.value) {
		if (rule.kind === "table") {
			for (const entry of rule.entries) {
				if (entry.label === removed.id) entry.label = "";
			}
		}
	}
	for (const matcher of matchers.value) {
		if (matcher.label === removed.id) matcher.label = "";
	}
}

// Label scopes
function addScope() {
	scopes.value = [
		...scopes.value,
		{ key: crypto.randomUUID(), name: "", labels: [] },
	];
}
function removeScope(key: string) {
	scopes.value = scopes.value.filter((s) => s.key !== key);
}

// Custom matchers
function addMatcher() {
	matchers.value = [
		...matchers.value,
		{ key: crypto.randomUUID(), name: "", label: "", kind: "pattern" },
	];
}
function removeMatcher(key: string) {
	matchers.value = matchers.value.filter((m) => m.key !== key);
}

function defaultAction(): EditableAction {
	return { modalities: { text: { textKind: "remove" } } };
}

function newPredicatedRule(): EditablePredicatedRule {
	return {
		kind: "predicated",
		key: crypto.randomUUID(),
		name: "",
		predicates: [{ kind: "confidence", min: 0.5 }],
		action: defaultAction(),
	};
}
function newTableRule(): EditableTableRule {
	return {
		kind: "table",
		key: crypto.randomUUID(),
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

// Validation, split per card
const metaValid = computed(() => displayName.value.trim().length >= 3);
const definitionValid = computed(() => {
	// Rules are optional (a policy may be labels + fallback only), but each rule
	// that exists must be named, and the policy has to do *something* — at least
	// one rule or a fallback.
	const rulesNamed = rules.value.every((r) => r.name.trim().length > 0);
	const doesSomething = rules.value.length > 0 || hasFallback.value;
	// Every `label in scope` condition must reference a scope this policy
	// defines — otherwise the rule would serialize an empty/dangling scope name.
	const scopeRefsResolve = rules.value.every((r) =>
		r.kind !== "predicated"
			? true
			: r.predicates.every(
					(p) =>
						p.kind !== "label_in_scope" ||
						scopeNames.value.includes((p.values ?? "").trim()),
				),
	);
	// A scope with labels but no name is dropped on serialize (buildScopes), so
	// saving would silently discard the reviewer's labels. Require a name whenever
	// a scope carries labels; a freshly-added empty scope stays valid so it doesn't
	// block saving mid-edit.
	const scopesNamed = scopes.value.every(
		(s) => s.labels.length === 0 || s.name.trim().length > 0,
	);
	// A matcher that's been given a name, a label, or match content must be
	// complete (name + label + pattern/terms), so a save never silently drops a
	// half-filled recognizer. A wholly-empty freshly-added row stays valid. When
	// set, confidence must be a finite value in [0, 1] (the EditableMatcher
	// contract) — the input's min/max don't constrain a typed value.
	const matchersComplete = matchers.value.every((m) => {
		const name = m.name.trim();
		const label = m.label.trim();
		const content =
			m.kind === "pattern" ? (m.pattern ?? "").trim() : (m.terms ?? "").trim();
		const confidenceValid =
			m.confidence === undefined ||
			(Number.isFinite(m.confidence) && m.confidence >= 0 && m.confidence <= 1);
		if (!confidenceValid) return false;
		const touched = !!(name || label || content || m.confidence !== undefined);
		return !touched || (!!name && !!label && !!content);
	});
	return (
		rulesNamed &&
		doesSomething &&
		scopeRefsResolve &&
		scopesNamed &&
		matchersComplete
	);
});
const isValid = computed(() => metaValid.value && definitionValid.value);

// Snapshots of the loaded policy, used to detect per-card changes (edit mode).
const metaBaseline = ref("");
const definitionBaseline = ref("");

function currentInput() {
	return {
		displayName: displayName.value,
		description: description.value,
		rules: rules.value,
		fallback: hasFallback.value ? fallback.value : null,
		labels: labels.value,
		scopes: scopes.value,
		matchers: matchers.value,
	};
}
function metaSnapshot(): string {
	return JSON.stringify({
		displayName: displayName.value.trim(),
		description: description.value.trim(),
	});
}
function definitionSnapshot(): string {
	// Compare the editor state (not the built definition — that mints fresh
	// UUIDs each call, which would always look changed). Strip local-only keys.
	return JSON.stringify({
		rules: rules.value.map((r) =>
			r.kind === "table"
				? {
						kind: "table",
						name: r.name.trim(),
						description: r.description?.trim() ?? "",
						entries: r.entries.map((e) => ({
							label: e.label.trim(),
							action: e.action,
						})),
					}
				: {
						kind: "predicated",
						name: r.name.trim(),
						description: r.description?.trim() ?? "",
						predicates: r.predicates,
						action: r.action,
					},
		),
		fallback: hasFallback.value ? fallback.value : null,
		labels: labels.value.map((l) => ({
			name: l.name.trim(),
			description: l.description?.trim() ?? "",
			tags: l.tags ?? "",
		})),
		scopes: scopes.value.map((s) => ({
			name: s.name.trim(),
			description: s.description?.trim() ?? "",
			labels: [...s.labels].sort(),
		})),
		matchers: matchers.value.map((m) => ({
			name: m.name.trim(),
			label: m.label.trim(),
			confidence: m.confidence ?? null,
			kind: m.kind,
			pattern: m.pattern?.trim() ?? "",
			terms: m.terms?.trim() ?? "",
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

// Whether saving can go ahead: valid, and (editing) actually changed.
// Why the loaded policy's definition can't be edited here, or `null`.
const unreadable = ref<string | null>(null);

const canSubmit = computed(
	() =>
		!unreadable.value && isValid.value && (!isEdit.value || hasChanges.value),
);

// Populate from the policy prop (edit) or start fresh (create).
function populate(policy: WorkspacePolicy | null) {
	if (policy) {
		displayName.value = policy.displayName;
		description.value = policy.description ?? "";
		// Read the stored definition into the editor model, all or nothing: a
		// definition the editor can't read is shown as such, never as an empty
		// policy a save would then write over.
		try {
			const { definition } = policy;
			rules.value = rulesFromDefinition(definition);
			fallback.value = fallbackFromDefinition(definition) ?? {
				modalities: {},
			};
			labels.value = labelsFromDefinition(definition);
			scopes.value = scopesFromDefinition(definition);
			matchers.value = matchersFromDefinition(definition);
			unreadable.value = null;
		} catch (err) {
			unreadable.value = getErrorMessage(err, "");
		}
	} else {
		displayName.value = "";
		description.value = "";
		// Start with no rules — the user adds them explicitly (a policy may
		// also be labels + fallback only).
		rules.value = [];
		fallback.value = { modalities: {} };
		labels.value = [];
		scopes.value = [];
		matchers.value = [];
		unreadable.value = null;
	}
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

// Edit: one save sends a partial UpdatePolicy containing only the cards that
// actually changed. Once it saves, what was sent becomes the baseline, so the
// button disables again and edits made meanwhile still count as changes. A
// failed save leaves the edits unsaved, to retry.
async function saveEdit() {
	if (!props.policy || !props.save || !isValid.value || !hasChanges.value)
		return;
	const updates: UpdateWorkspacePolicy = {};
	if (hasMetaChanges.value) {
		updates.displayName = displayName.value.trim();
		updates.description = description.value.trim() || undefined;
	}
	if (hasDefinitionChanges.value) {
		updates.definition = buildDefinition(currentInput());
	}
	const sentMeta = metaSnapshot();
	const sentDefinition = definitionSnapshot();
	if (!(await props.save(props.policy.id, updates))) return;
	metaBaseline.value = sentMeta;
	definitionBaseline.value = sentDefinition;
}

// Saving lives in the page's header; it drives the form through these.
function submit() {
	if (isEdit.value) saveEdit();
	else submitCreate();
}
defineExpose({ submit, reset, canSubmit, hasChanges });

// One line on what a rule does, for its row in the list.
function listSummary(rule: EditableRule): string {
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
			const values = (p.values ?? "").trim() || "…";
			if (p.kind === "label_one_of")
				return t("policies.editor.summary.label", { values });
			if (p.kind === "tag_one_of")
				return t("policies.editor.summary.tag", { values });
			if (p.kind === "label_in_scope")
				return t("policies.editor.summary.scope", { values });
			return t("policies.editor.summary.coref", { values });
		})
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
            <span
              class="truncate font-medium"
              :class="rule.name.trim() ? 'text-foreground' : 'text-muted-foreground'"
            >
              {{ rule.name.trim() || t("policies.editor.untitledRule") }}
            </span>
            <span />
            <span class="line-clamp-2 text-xs text-muted-foreground">
              {{ listSummary(rule) }}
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
          <span class="font-medium text-foreground">{{ t("policies.editor.otherwise") }}</span>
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
          class="mt-1 w-full bg-transparent text-xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground/60"
        />

        <!-- Conditional rule: when all of these hold, then this. -->
        <template v-if="selectedRule.kind === 'predicated'">
          <h3 class="mt-7 mb-2 text-[13px] font-medium">
            {{ t("policies.editor.whenAll") }}
          </h3>
          <div class="divide-y divide-border/60 rounded-lg border border-border/60">
            <div
              v-for="(pred, i) in selectedRule.predicates"
              :key="i"
              class="flex min-h-11 items-center gap-2 py-1.5 pr-1.5 pl-2"
            >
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
              <TagInput
                v-else-if="pred.kind === 'tag_one_of'"
                v-model="pred.values"
                :placeholder="t('policies.editor.valuesPlaceholder.tag_one_of')"
                class="flex-1"
              />
              <Input
                v-else
                v-model="pred.values"
                :placeholder="t(`policies.editor.valuesPlaceholder.${pred.kind}`)"
                class="flex-1 font-mono"
              />
              <span class="flex-1" />
              <Button
                variant="ghost"
                size="icon"
                class="shrink-0 text-muted-foreground"
                :disabled="selectedRule.predicates.length <= 1"
                :aria-label="t('common.remove')"
                @click="removePredicate(selectedRule, i)"
              >
                <X :size="14" />
              </Button>
            </div>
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
            class="rounded-lg border border-border/60"
          />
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
                    :extra-labels="customLabelOptions"
                    :placeholder="t('policies.editor.table.labelPlaceholder')"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  class="shrink-0 text-muted-foreground hover:text-destructive"
                  :aria-label="t('policies.editor.table.removeEntry')"
                  @click="removeEntry(selectedRule, entry.key)"
                >
                  <Trash2 :size="14" />
                </Button>
              </div>
              <ModalityActionEditor :action="entry.action" required />
            </div>
          </div>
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
          class="rounded-lg border border-border/60"
        />

        <EmptyState
          v-if="!rules.length && !readonly"
          compact
          class="mt-10 rounded-lg border border-dashed border-border/60"
          :icon="ListOrdered"
          :title="t('policies.editor.noRules')"
          :description="t('policies.editor.noRulesHint')"
        >
          <Button variant="outline" size="sm" @click="addRule('predicated')">
            <Plus :size="14" />
            {{ t("policies.editor.addPredicatedRule") }}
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
            v-model="scope.name"
            :placeholder="t('policies.editor.scopes.namePlaceholder')"
            :aria-label="t('policies.editor.scopes.label')"
            :aria-invalid="
              scope.labels.length > 0 && !scope.name.trim() ? 'true' : undefined
            "
            class="w-44 shrink-0 font-mono"
          />
          <div class="min-w-0 flex-1">
            <LabelPicker
              v-model="scope.labels"
              :extra-labels="customLabelOptions"
              borderless
            />
          </div>
        </VocabularyRow>
      </VocabularySection>

      <VocabularySection
        :title="t('policies.editor.labels.label')"
        :count="labels.length"
        :hint="t('policies.editor.labels.hint')"
        :add-label="t('policies.editor.labels.add')"
        :readonly="readonly"
        @add="addLabel"
      >
        <VocabularyRow
          v-for="label in labels"
          :key="label.key"
          :readonly="readonly"
          @remove="removeLabel(label.key)"
        >
          <Input
            v-model="label.name"
            :placeholder="t('policies.editor.labels.namePlaceholder')"
            :aria-label="t('policies.editor.labels.label')"
            class="w-44 shrink-0 font-mono"
          />
          <div class="min-w-0 flex-1 space-y-2">
            <Input
              v-model="label.description"
              :placeholder="t('policies.editor.labels.descriptionPlaceholder')"
            />
            <TagInput
              v-model="label.tags"
              :placeholder="t('policies.editor.labels.tagsPlaceholder')"
            />
          </div>
        </VocabularyRow>
      </VocabularySection>

      <VocabularySection
        :title="t('policies.editor.matchers.label')"
        :count="matchers.length"
        :hint="t('policies.editor.matchers.hint')"
        :add-label="t('policies.editor.matchers.add')"
        :readonly="readonly"
        @add="addMatcher"
      >
        <VocabularyRow
          v-for="matcher in matchers"
          :key="matcher.key"
          :readonly="readonly"
          @remove="removeMatcher(matcher.key)"
        >
          <Input
            v-model="matcher.name"
            :placeholder="t('policies.editor.matchers.namePlaceholder')"
            :aria-label="t('policies.editor.matchers.label')"
            :aria-invalid="
              !matcher.name.trim() &&
              (matcher.label || matcher.pattern || matcher.terms)
                ? 'true'
                : undefined
            "
            class="w-44 shrink-0 font-mono"
          />
          <div class="min-w-0 flex-1 space-y-2">
            <div class="flex items-center gap-2">
              <Select v-model="matcher.kind">
                <SelectTrigger class="w-28 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pattern">
                    {{ t("policies.editor.matchers.kind.pattern") }}
                  </SelectItem>
                  <SelectItem value="terms">
                    {{ t("policies.editor.matchers.kind.terms") }}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Input
                v-if="matcher.kind === 'pattern'"
                v-model="matcher.pattern"
                :placeholder="t('policies.editor.matchers.patternPlaceholder')"
                class="flex-1 font-mono"
              />
              <TagInput
                v-else
                v-model="matcher.terms"
                :placeholder="t('policies.editor.matchers.termsPlaceholder')"
                class="flex-1"
              />
            </div>
            <div class="flex items-center gap-2">
              <div class="min-w-0 flex-1">
                <LabelSelect
                  v-model="matcher.label"
                  :extra-labels="customLabelOptions"
                  :placeholder="t('policies.editor.matchers.labelPlaceholder')"
                />
              </div>
              <ConfidenceInput
                v-model="matcher.confidence"
                class="shrink-0"
                :label="t('policies.editor.matchers.confidence')"
                :placeholder="t('policies.editor.matchers.confidenceAuto')"
              />
            </div>
          </div>
        </VocabularyRow>
      </VocabularySection>
    </div>
  </fieldset>
</template>
