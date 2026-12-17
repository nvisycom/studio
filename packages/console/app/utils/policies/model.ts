import type {
	Attribution,
	AudioRedaction,
	ImageRedaction,
	ModalityRedactions,
	Predicate,
	TextRedaction,
} from "@nvisy/sdk/datatypes";

/**
 * The policy editor's model: a flattened, editable representation of the SDK
 * policy schema. It covers AND-ed leaf conditions (confidence / label / tag /
 * label_in_scope / co_ref), per-modality redaction operators (text / image /
 * audio / tabular), table rules, a fallback action, and label scopes. What it
 * doesn't edit travels with it untouched and is written back as it was: a
 * rule's id and attribution, a scope's attribution, conditions it can't show
 * (`any` / `not` / a nested `all`), and operator settings it has no field for.
 */

// Leaf predicates the editor exposes: every SDK predicate kind except the
// recursive combinators (`all` / `any` / `not`).
export type PredicateKind = Exclude<Predicate["kind"], "all" | "any" | "not">;

/** A single condition. `all` of a rule's conditions must hold (AND). */
export interface EditablePredicate {
	kind: PredicateKind;
	/** For `confidence`: minimum in [0,1]. */
	min?: number;
	/**
	 * For `label_one_of` / `tag_one_of`: comma-separated values. For `label_in_scope`
	 * (a scope name) / `co_ref` (a cluster id): a single value.
	 */
	values?: string;
}

/** Whether a condition is filled in enough to save. */
export function predicateComplete(p: EditablePredicate): boolean {
	if (p.kind === "confidence")
		return p.min != null && Number.isFinite(p.min) && p.min >= 0 && p.min <= 1;
	return csvToList(p.values).length > 0;
}

export type Modality = "text" | "image" | "audio" | "tabular";

/** Every kind of content a policy can act on, in the order the editor lists them. */
export const MODALITIES: readonly Modality[] = [
	"text",
	"image",
	"audio",
	"tabular",
];

// The operator kinds the editor offers, in the order it lists them. Each list
// is checked against its SDK union, so a renamed or dropped kind fails the
// build; a kind the SDK adds and these lack makes a stored policy unreadable
// rather than rewritten (see parse).
export const COMMON_TEXT_REDACTION_KINDS = [
	"replace",
	"mask",
	"remove",
	"keep",
] as const satisfies readonly TextRedaction["kind"][];
export const ADVANCED_TEXT_REDACTION_KINDS = [
	"truncate",
	"hash",
	"hmac_hash",
	"pseudonymize",
	"fake",
	"encrypt",
	"generalize_date",
	"clamp",
] as const satisfies readonly TextRedaction["kind"][];
export const TEXT_REDACTION_KINDS = [
	...COMMON_TEXT_REDACTION_KINDS,
	...ADVANCED_TEXT_REDACTION_KINDS,
] as const;
export const IMAGE_REDACTION_KINDS = [
	"blur",
	"pixelate",
	"cover",
	"keep",
] as const satisfies readonly ImageRedaction["kind"][];
export const AUDIO_REDACTION_KINDS = [
	"cover",
	"beep",
	"remove",
	"keep",
] as const satisfies readonly AudioRedaction["kind"][];

export type TextRedactionKind = (typeof TEXT_REDACTION_KINDS)[number];
export type ImageRedactionKind = (typeof IMAGE_REDACTION_KINDS)[number];
export type AudioRedactionKind = (typeof AUDIO_REDACTION_KINDS)[number];

/** SHA-2 variant for the hashing operators (`hash` / `hmac_hash`). */
export type HashAlgorithm = "sha256" | "sha512";
/**
 * Tabular redaction: a cell operation (the full text vocabulary, wrapped in a
 * `cell` operator) or dropping the whole row / column. The `drop_*` kinds carry
 * no params.
 */
export type TabularRedactionKind =
	| TextRedactionKind
	| "drop_row"
	| "drop_column";

/** The row/column-dropping tabular kinds (no cell operator, no params). */
export const TABULAR_DROP_KINDS = ["drop_row", "drop_column"] as const;
export type TabularDropKind = (typeof TABULAR_DROP_KINDS)[number];
export const isTabularDropKind = (
	kind: TabularRedactionKind | undefined,
): kind is TabularDropKind => kind === "drop_row" || kind === "drop_column";

/** A per-modality redaction operator with the params its kind needs. */
export interface EditableOperator {
	textKind?: TextRedactionKind;
	imageKind?: ImageRedactionKind;
	audioKind?: AudioRedactionKind;
	tabularKind?: TabularRedactionKind; // reuses the text vocabulary via `cell`
	/** text/tabular mask char. */
	maskChar?: string;
	/** text/tabular replace template. */
	template?: string;
	/** text/tabular chars kept at the start (mask / truncate). */
	keepPrefix?: number;
	/** text/tabular chars kept at the end (mask / truncate). */
	keepSuffix?: number;
	/** text/tabular hash variant (hash / hmac_hash). */
	algorithm?: HashAlgorithm;
	/** text/tabular hash salt. */
	salt?: string;
	/** image blur sigma. */
	sigma?: number;
	/** image pixelate block size. */
	blockSize?: number;
	/** audio beep frequency (Hz). */
	hz?: number;
}

/**
 * A rule action / fallback: per-modality redaction operators (`ModalityRedactions`).
 * Only configured modalities are sent.
 */
export interface EditableAction {
	modalities: Partial<Record<Modality, EditableOperator>>;
	/** The action as stored, so an operator keeps the settings the editor has
	 *  no field for while its kind stays the same. */
	stored?: ModalityRedactions;
}

/** Whether a number field is empty: unset, or cleared (a cleared number input
 *  binds as ""). */
function isEmpty(value: number | undefined): boolean {
	return value == null || (value as unknown) === "";
}
/** A number field that is empty, or a whole number of at least `min`. */
function wholeAtLeast(value: number | undefined, min: number): boolean {
	return isEmpty(value) || (Number.isInteger(value) && value! >= min);
}
/** A number field that is empty, or at least `min`. */
function atLeast(value: number | undefined, min: number): boolean {
	return isEmpty(value) || (Number.isFinite(value) && value! >= min);
}

/**
 * Whether an action's operator settings are in range: the minimums their fields
 * declare, which typed input can get around. Checked before saving, since the
 * builder writes settings as entered.
 */
export function actionValid(action: EditableAction): boolean {
	return Object.values(action.modalities).every(
		(op) =>
			!op ||
			(wholeAtLeast(op.keepPrefix, 0) &&
				wholeAtLeast(op.keepSuffix, 0) &&
				wholeAtLeast(op.blockSize, 2) &&
				atLeast(op.sigma, 1) &&
				atLeast(op.hz, 1)),
	);
}

/** Whether an operator leaves its matches as they are. A kind left unset
 *  defaults to one that redacts. */
export function keepsMatches(
	op: EditableOperator,
	modality: Modality,
): boolean {
	const kind = {
		text: op.textKind,
		tabular: op.tabularKind,
		image: op.imageKind,
		audio: op.audioKind,
	}[modality];
	return kind === "keep";
}

/** What every rule carries besides how it dispatches. */
interface EditableRuleBase {
	/** Local-only key for list rendering. */
	key: string;
	/** The rule's id: the stored one, or minted when the rule is added, so it
	 *  stays the same across saves. */
	id: string;
	name: string;
	description?: string;
	/** The authority the rule answers to, kept as stored. */
	attribution?: Attribution;
}

/** A predicated (When → Then) rule: a condition applies one action. */
export interface EditablePredicatedRule extends EditableRuleBase {
	kind: "predicated";
	predicates: EditablePredicate[];
	/** Conditions the editor can't show (`any` / `not` / a nested `all`), AND-ed
	 *  with `predicates` and saved unchanged. */
	hidden: Predicate[];
	action: EditableAction;
}

/** One `label → action` row of a table rule. */
export interface EditableLabelEntry {
	key: string;
	/** The label this entry matches on. */
	label: string;
	action: EditableAction;
}

/** A table rule: a lookup of per-label actions (no predicate). */
export interface EditableTableRule extends EditableRuleBase {
	kind: "table";
	entries: EditableLabelEntry[];
}

export type EditableRule = EditablePredicatedRule | EditableTableRule;

/** A named set of labels a policy detects; a rule matches it via `label_in_scope`. */
export interface EditableScope {
	key: string;
	name: string;
	description?: string;
	/** Label ids this scope covers. */
	labels: string[];
	/** The authority that defines the set, kept as stored. */
	attribution?: Attribution;
}

/** The full editor input for building a create/update policy payload. */
export interface PolicyInput {
	displayName: string;
	description?: string;
	rules: EditableRule[];
	/** Catch-all action when no rule matches; a modality it leaves unset
	 *  takes the default (see `DEFAULT_FALLBACK`). */
	fallback: EditableAction;
	/** Named label sets this policy detects; rules reference them by name. */
	scopes?: EditableScope[];
}

/** Default text action used whenever an action would otherwise be empty. */
export const DEFAULT_TEXT_TEMPLATE = "[{label}]";

/** Parse a comma-separated field into trimmed, non-empty values. */
export function csvToList(csv?: string): string[] {
	return (csv ?? "")
		.split(",")
		.map((v) => v.trim())
		.filter(Boolean);
}

/** The scopes a condition names, through any nesting. */
export function predicateScopes(p: Predicate): string[] {
	switch (p.kind) {
		case "label_in_scope":
			return [p.scope];
		case "all":
		case "any":
			return p.predicates.flatMap(predicateScopes);
		case "not":
			return predicateScopes(p.predicate);
		default:
			return [];
	}
}

/** A condition with every reference to scope `from` renamed to `to`. */
export function renameScopeIn(
	p: Predicate,
	from: string,
	to: string,
): Predicate {
	switch (p.kind) {
		case "label_in_scope":
			return p.scope === from ? { ...p, scope: to } : p;
		case "all":
		case "any":
			return {
				...p,
				predicates: p.predicates.map((q) => renameScopeIn(q, from, to)),
			};
		case "not":
			return { ...p, predicate: renameScopeIn(p.predicate, from, to) };
		default:
			return p;
	}
}
