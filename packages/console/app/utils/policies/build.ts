import type {
	AudioRedaction,
	CreateWorkspacePolicy,
	Fallback,
	ImageRedaction,
	LabelScope,
	ModalityRedactions,
	PolicyDraft,
	PolicyRule,
	Predicate,
	TextRedaction,
} from "@nvisy/sdk/datatypes";
import type {
	EditableAction,
	EditableOperator,
	EditablePredicate,
	EditableRule,
	PolicyInput,
	TextRedactionKind,
} from "./model";
import { csvToList, isTabularDropKind } from "./model";

// Operator numbers go out as entered (their fields set the minimums), so a
// stored value the editor didn't touch is written back as it was.

/** A whole number, or none when the field is empty. */
function whole(value: number | undefined): number | undefined {
	if (value == null || !Number.isFinite(value)) return undefined;
	return Math.floor(value);
}

/** A number, or none when the field is empty. */
function number(value: number | undefined): number | undefined {
	return value == null || !Number.isFinite(value) ? undefined : value;
}

/** A trimmed string, or none when it's blank. */
function text(value: string | undefined): string | undefined {
	return value?.trim() || undefined;
}

/**
 * An operator as edited, on top of the stored one when it's the same kind, so
 * settings the editor has no field for survive. `edited` names every field the
 * editor owns for that kind; one left empty is dropped, never kept from before.
 */
function overlay<T extends { kind: string }>(
	stored: T | undefined,
	edited: T,
): T {
	const merged: Record<string, unknown> = {
		...(stored?.kind === edited.kind ? stored : {}),
		...edited,
	};
	for (const key of Object.keys(merged))
		if (merged[key] === undefined) delete merged[key];
	return merged as T;
}

function buildCondition(p: EditablePredicate): Predicate {
	switch (p.kind) {
		case "confidence":
			return { kind: "confidence", min: Math.min(1, Math.max(0, p.min ?? 0)) };
		case "label_one_of":
			return { kind: "label_one_of", labels: csvToList(p.values) };
		case "tag_one_of":
			return { kind: "tag_one_of", tags: csvToList(p.values) };
		case "label_in_scope":
			return { kind: "label_in_scope", scope: (p.values ?? "").trim() };
		case "co_ref":
			return { kind: "co_ref", cluster: (p.values ?? "").trim() };
	}
}

/** A rule's predicate: its conditions and the hidden ones, AND-ed. */
function buildPredicate(
	predicates: EditablePredicate[],
	hidden: Predicate[],
): Predicate {
	const parts = [...predicates.map(buildCondition), ...hidden];
	return parts.length === 1 ? parts[0]! : { kind: "all", predicates: parts };
}

/** A text-vocabulary operator (shared by text and tabular `cell`). */
function buildTextOp(
	op: EditableOperator,
	kind: TextRedactionKind,
	stored: TextRedaction | undefined,
): TextRedaction {
	switch (kind) {
		case "mask":
			return overlay(stored, {
				kind,
				mask_char: op.maskChar || undefined,
				keep_prefix: whole(op.keepPrefix),
				keep_suffix: whole(op.keepSuffix),
			});
		case "truncate":
			return overlay(stored, {
				kind,
				keep_prefix: whole(op.keepPrefix),
				keep_suffix: whole(op.keepSuffix),
			});
		case "replace":
			return overlay(stored, { kind, template: op.template || undefined });
		case "hash":
			return overlay(stored, {
				kind,
				algorithm: op.algorithm,
				salt: op.salt || undefined,
			});
		case "hmac_hash":
			return overlay(stored, { kind, algorithm: op.algorithm });
		default:
			// remove, keep, pseudonymize, encrypt, fake, clamp, generalize_date:
			// no field here, so a stored one keeps all its settings.
			return overlay(stored, { kind });
	}
}

function buildImageOp(
	op: EditableOperator,
	stored: ImageRedaction | undefined,
): ImageRedaction {
	const kind = op.imageKind ?? "blur";
	if (kind === "blur")
		return overlay(stored, { kind, sigma: number(op.sigma) });
	if (kind === "pixelate")
		return overlay(stored, { kind, block_size: whole(op.blockSize) });
	return overlay(stored, { kind });
}

function buildAudioOp(
	op: EditableOperator,
	stored: AudioRedaction | undefined,
): AudioRedaction {
	const kind = op.audioKind ?? "cover";
	if (kind === "beep") return overlay(stored, { kind, hz: number(op.hz) });
	return overlay(stored, { kind });
}

/** A rule action or the fallback, as the SDK's `ModalityRedactions`. */
function buildAction(action: EditableAction): ModalityRedactions {
	const mods = action.modalities;
	const stored = action.stored;
	const out: ModalityRedactions = {};
	if (mods.text) {
		out.text = buildTextOp(
			mods.text,
			mods.text.textKind ?? "replace",
			stored?.text,
		);
	}
	if (mods.image) out.image = buildImageOp(mods.image, stored?.image);
	if (mods.audio) out.audio = buildAudioOp(mods.audio, stored?.audio);
	if (mods.tabular) {
		const kind = mods.tabular.tabularKind ?? "replace";
		const cell =
			stored?.tabular?.kind === "cell" ? stored.tabular.spec : undefined;
		out.tabular = isTabularDropKind(kind)
			? { kind }
			: { kind: "cell", spec: buildTextOp(mods.tabular, kind, cell) };
	}
	return out;
}

function buildRule(r: EditableRule): PolicyRule {
	const rule: PolicyRule = {
		id: r.id,
		name: r.name.trim(),
		dispatch:
			r.kind === "table"
				? {
						kind: "table",
						operators: r.entries.map((e) => ({
							label: e.label.trim(),
							action: buildAction(e.action),
						})),
					}
				: {
						kind: "predicated",
						predicate: buildPredicate(r.predicates, r.hidden),
						action: buildAction(r.action),
					},
	};
	const description = text(r.description);
	if (description) rule.description = description;
	if (r.attribution) rule.attribution = r.attribution;
	return rule;
}

/** The named label sets this policy detects (referenced by `label_in_scope`). */
function buildScopes(input: PolicyInput): LabelScope[] {
	return (input.scopes ?? [])
		.filter((s) => s.name.trim())
		.map((s) => {
			const scope: LabelScope = { name: s.name.trim(), labels: s.labels };
			const description = text(s.description);
			if (description) scope.description = description;
			if (s.attribution) scope.attribution = s.attribution;
			return scope;
		});
}

/**
 * The catch-all a policy starts with, as the engine defines it: nothing of a
 * finding left in any modality (text and cells removed, an image region
 * covered, an audio interval silenced).
 */
export const DEFAULT_FALLBACK: Fallback = {
	text: { kind: "remove" },
	tabular: { kind: "cell", spec: { kind: "remove" } },
	image: { kind: "cover" },
	audio: { kind: "cover" },
};

/**
 * The fallback as the SDK's `Fallback`: an operator in every modality, each
 * the editor leaves unset taken from {@link DEFAULT_FALLBACK}.
 */
function buildFallback(action: EditableAction): Fallback {
	const built = buildAction(action);
	return {
		text: built.text ?? DEFAULT_FALLBACK.text,
		tabular: built.tabular ?? DEFAULT_FALLBACK.tabular,
		image: built.image ?? DEFAULT_FALLBACK.image,
		audio: built.audio ?? DEFAULT_FALLBACK.audio,
	};
}

/**
 * The policy draft shared by create and update: the name, description, rules,
 * scopes and fallback.
 */
export function buildDefinition(input: PolicyInput): PolicyDraft {
	const draft: PolicyDraft = {
		name: input.displayName.trim(),
		fallback: buildFallback(input.fallback),
	};
	const description = text(input.description);
	if (description) draft.description = description;
	if (input.rules.length) draft.rules = input.rules.map(buildRule);
	const scopes = buildScopes(input);
	if (scopes.length) draft.scopes = scopes;
	return draft;
}

/** A `CreateWorkspacePolicy` for an inline draft built in the editor. */
export function buildCreatePolicy(input: PolicyInput): CreateWorkspacePolicy {
	return {
		displayName: input.displayName.trim(),
		description: text(input.description),
		source: "inline",
		definition: buildDefinition(input),
	};
}
