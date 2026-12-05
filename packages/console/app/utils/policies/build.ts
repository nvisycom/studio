import type {
	CreateWorkspacePolicy,
	LabelScope,
	ModalityRedactions,
	PolicyDraft,
	PolicyRule,
	TextRedaction,
} from "@nvisy/sdk/datatypes";
import type {
	EditableAction,
	EditableOperator,
	EditablePredicate,
	PolicyInput,
	SdkPredicate,
	TextRedactionKind,
} from "./model";
import { csvToList, DEFAULT_TEXT_TEMPLATE, isTabularDropKind } from "./model";

/**
 * Coerce an editor number to a non-negative integer (or a fallback when unset).
 * The inputs carry `min` attributes, but those don't guard this save path, so a
 * negative or fractional value is normalized here before it reaches the SDK.
 */
function nonNegative(value: number | undefined, fallback: number): number {
	if (value == null || !Number.isFinite(value)) return fallback;
	return Math.max(0, Math.floor(value));
}

/** Build one SDK predicate condition from an editable condition. */
function buildCondition(p: EditablePredicate): SdkPredicate {
	switch (p.kind) {
		case "confidence":
			return {
				kind: "confidence",
				min: Math.min(1, Math.max(0, p.min ?? 0)),
			};
		case "label_one_of":
			return { kind: "label_one_of", labels: csvToList(p.values) };
		case "label_in_scope":
			return { kind: "label_in_scope", scope: (p.values ?? "").trim() };
		case "co_ref":
			return { kind: "co_ref", cluster: (p.values ?? "").trim() };
		default:
			return { kind: "tag_one_of", tags: csvToList(p.values) };
	}
}

/** Build the SDK `Predicate` for a rule from its editable conditions. */
function buildPredicate(predicates: EditablePredicate[]): SdkPredicate {
	const parts = predicates.map(buildCondition);
	// A single predicate stands alone; multiple are AND-ed via `all`.
	return parts.length === 1 ? parts[0]! : { kind: "all", predicates: parts };
}

/** Build a text-vocabulary operator (shared by text and tabular `cell`). */
function buildTextOp(
	op: EditableOperator,
	kind: TextRedactionKind,
): TextRedaction {
	switch (kind) {
		case "mask": {
			const prefix = nonNegative(op.keepPrefix, 0);
			const suffix = nonNegative(op.keepSuffix, 0);
			return {
				kind: "mask",
				mask_char: op.maskChar || "*",
				...(prefix ? { keep_prefix: prefix } : {}),
				...(suffix ? { keep_suffix: suffix } : {}),
			};
		}
		case "replace":
			return {
				kind: "replace",
				template: op.template || DEFAULT_TEXT_TEMPLATE,
			};
		case "hash":
			return {
				kind: "hash",
				algorithm: op.algorithm ?? "sha256",
				...(op.salt?.trim() ? { salt: op.salt.trim() } : {}),
			};
		case "hmac_hash":
			return { kind: "hmac_hash", algorithm: op.algorithm ?? "sha256" };
		case "truncate": {
			const prefix = nonNegative(op.keepPrefix, 0);
			const suffix = nonNegative(op.keepSuffix, 0);
			return {
				kind: "truncate",
				...(prefix ? { keep_prefix: prefix } : {}),
				...(suffix ? { keep_suffix: suffix } : {}),
			};
		}
		case "fake":
			// Params (language, seed) aren't surfaced yet; ship the default template.
			return { kind: "fake", fallback_template: DEFAULT_TEXT_TEMPLATE };
		case "clamp":
			// Numeric bucketing params aren't surfaced yet; the bare operator
			// defaults to erasing non-numeric values.
			return { kind: "clamp" };
		case "generalize_date":
			// Date params aren't surfaced yet; the SDK defaults to year / ISO.
			return { kind: "generalize_date", granularity: "year", style: "iso" };
		default:
			return { kind }; // remove | keep | pseudonymize | encrypt
	}
}

/** Build the SDK `ModalityRedactions` map from the editable operators. */
function buildModalities(
	mods: EditableAction["modalities"],
): ModalityRedactions {
	const out: ModalityRedactions = {};

	if (mods.text) {
		out.text = buildTextOp(mods.text, mods.text.textKind ?? "replace");
	}
	if (mods.image) {
		const k = mods.image.imageKind ?? "blur";
		if (k === "blur")
			out.image = {
				kind: "blur",
				sigma: Math.max(1, nonNegative(mods.image.sigma, 8)),
			};
		else if (k === "pixelate")
			out.image = {
				kind: "pixelate",
				block_size: Math.max(2, nonNegative(mods.image.blockSize, 16)),
			};
		else out.image = { kind: k }; // cover | keep
	}
	if (mods.audio) {
		const k = mods.audio.audioKind ?? "cover";
		if (k === "beep")
			out.audio = {
				kind: "beep",
				hz: Math.max(1, nonNegative(mods.audio.hz, 1000)),
				amplitude: 0.5,
				waveform: "sine",
			};
		else out.audio = { kind: k }; // remove | keep | cover
	}
	if (mods.tabular) {
		const k = mods.tabular.tabularKind ?? "replace";
		if (isTabularDropKind(k)) {
			// Drop the whole row / column — no cell operator, no params.
			out.tabular = { kind: k };
		} else {
			// The text vocabulary maps onto the tabular `cell` operator.
			out.tabular = { kind: "cell", spec: buildTextOp(mods.tabular, k) };
		}
	}
	return out;
}

/**
 * Build the SDK `ModalityRedactions` (a rule action or fallback) from an
 * editable action. Defaults to a text replace when nothing is configured so
 * the action is never empty.
 */
function buildAction(action: EditableAction): ModalityRedactions {
	const mods = action.modalities;
	return Object.keys(mods).length > 0
		? buildModalities(mods)
		: { text: { kind: "replace", template: DEFAULT_TEXT_TEMPLATE } };
}

/** Build a single SDK rule (predicated or table) from an editable rule. */
function buildRule(r: PolicyInput["rules"][number]): PolicyRule {
	const base = {
		id: crypto.randomUUID(),
		name: r.name.trim(),
		description: r.description?.trim() || undefined,
	};
	return {
		...base,
		dispatch:
			r.kind === "table"
				? {
						kind: "table",
						operators: r.entries
							.filter((e) => e.label.trim())
							.map((e) => ({
								label: e.label.trim(),
								action: buildAction(e.action),
							})),
					}
				: {
						kind: "predicated",
						predicate: buildPredicate(r.predicates),
						action: buildAction(r.action),
					},
	};
}

/** Build the named label sets this policy detects (referenced by `label_in_scope`). */
function buildScopes(input: PolicyInput): LabelScope[] | undefined {
	const scopes: LabelScope[] = (input.scopes ?? [])
		.filter((s) => s.name.trim() && s.labels.length > 0)
		.map((s) => ({
			name: s.name.trim(),
			...(s.description?.trim() ? { description: s.description.trim() } : {}),
			labels: s.labels,
		}));
	return scopes.length > 0 ? scopes : undefined;
}

/**
 * Build the SDK policy draft body shared by create and update — the policy name,
 * description, predicated/table rules, and the fallback. The policy body has no
 * home for custom labels or custom matchers, so those editor sections are not
 * persisted (no authoring input accepts them yet — see nvisycom/server#316).
 */
export function buildDefinition(input: PolicyInput): PolicyDraft {
	const rules = input.rules.map(buildRule);
	const scopes = buildScopes(input);

	return {
		name: input.displayName.trim(),
		description: input.description?.trim() || undefined,
		// `rules` is optional; omit it entirely for a fallback-only policy.
		...(rules.length > 0 ? { rules } : {}),
		...(input.fallback ? { fallback: buildAction(input.fallback) } : {}),
		...(scopes ? { scopes } : {}),
	};
}

/**
 * Assemble a `CreateWorkspacePolicy` payload from the editor's field values.
 * `CreateWorkspacePolicy` is a discriminated union (`source:
 * "template" | "inline" | "labels"`); the editor always builds an inline draft.
 */
export function buildCreatePolicy(input: PolicyInput): CreateWorkspacePolicy {
	return {
		displayName: input.displayName.trim(),
		description: input.description?.trim() || undefined,
		source: "inline",
		definition: buildDefinition(input),
	};
}
