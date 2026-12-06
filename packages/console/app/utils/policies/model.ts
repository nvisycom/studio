import type {
	AudioRedaction,
	ImageRedaction,
	LocalizedText,
	ModalityRedactions,
	Predicate,
	TextRedaction,
} from "@nvisy/sdk/datatypes";

/**
 * The policy editor's model: a flattened, editable representation of the SDK
 * policy schema. It covers AND-only predicate conditions (confidence / label /
 * tag / label_in_scope / co_ref), per-modality redaction operators (text / image /
 * audio / tabular), table rules, a fallback action, custom labels, and label
 * scopes. Recursive predicate trees (`any` / `not`) are not yet exposed; the
 * build/parse steps preserve or degrade those.
 */

// A rule's `dispatch` is either predicated (a predicate plus one action) or a
// per-label table; these name the predicated arm's parts.
export type SdkPredicate = Predicate;
export type SdkAction = ModalityRedactions;

// Leaf predicates the editor exposes: every SDK predicate kind except the
// recursive combinators (`all` / `any` / `not`), which the flat editor can't
// build yet. Deriving from the SDK means a renamed/removed kind is a type error
// here instead of silently drifting.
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

export type Modality = "text" | "image" | "audio" | "tabular";

/** Every kind of content a policy can act on, in the order the editor lists them. */
export const MODALITIES: readonly Modality[] = [
	"text",
	"image",
	"audio",
	"tabular",
];

/** Compile-time assertion that `T` only names kinds the SDK union `U` defines. */
type SubsetOf<T extends U, U> = T;

// Curated subsets of the SDK operator vocabularies. The `SubsetOf` guard makes
// the build fail if the SDK renames or drops one of these kinds, without
// widening the editor to operators it can't construct.
export type TextRedactionKind = SubsetOf<
	| "remove"
	| "keep"
	| "mask"
	| "replace"
	| "hash"
	| "hmac_hash"
	| "truncate"
	| "pseudonymize"
	| "encrypt"
	| "fake"
	| "clamp"
	| "generalize_date",
	TextRedaction["kind"]
>;

/** SHA-2 variant for the hashing operators (`hash` / `hmac_hash`). */
export type HashAlgorithm = "sha256" | "sha512";
export type ImageRedactionKind = SubsetOf<
	"cover" | "keep" | "blur" | "pixelate",
	ImageRedaction["kind"]
>;
/** The editor supports every audio operator the SDK offers. */
export type AudioRedactionKind = AudioRedaction["kind"];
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

/** A predicated (When → Then) rule: a condition applies one action. */
export interface EditablePredicatedRule {
	kind: "predicated";
	/** Local-only key for list rendering; a fresh uuid is minted on submit. */
	key: string;
	name: string;
	description?: string;
	predicates: EditablePredicate[];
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
export interface EditableTableRule {
	kind: "table";
	key: string;
	name: string;
	description?: string;
	entries: EditableLabelEntry[];
}

export type EditableRule = EditablePredicatedRule | EditableTableRule;

/**
 * An entity-label catalog entry. The editor surfaces one locale's name +
 * description (`locale`); every other localization is retained verbatim in
 * `localizations` so editing a multilingual label never drops its other locales
 * on save.
 */
export interface EditableLabel {
	/** Local-only key for list rendering. */
	key: string;
	/** Stable label id (its `LabelRef`), so a scope can reference this label. */
	id: string;
	/** The locale the editable `name`/`description` map to (e.g. `"en"`). */
	locale: string;
	name: string;
	description?: string;
	/** comma-separated tags. */
	tags?: string;
	/** Every localization from the stored label, preserved across a save. */
	localizations: LocalizedText;
}

/** A named set of labels a policy detects; a rule matches it via `label_in_scope`. */
export interface EditableScope {
	key: string;
	name: string;
	description?: string;
	/** Label ids this scope covers. */
	labels: string[];
}

/**
 * A caller-defined recognizer: detects entities the built-in recognizers miss,
 * tagging each match with a chosen `label`. Matches either a regular expression
 * (`pattern`) or a fixed list of `terms`.
 */
export interface EditableMatcher {
	key: string;
	/** Recognizer name (its identity in the policy). */
	name: string;
	/** The label applied to matches (a LabelRef). */
	label: string;
	/** Confidence assigned to matches (0-1); defaults server-side when unset. */
	confidence?: number;
	/** How the matcher matches. */
	kind: "pattern" | "terms";
	/** Regular expression, when `kind` is `pattern`. */
	pattern?: string;
	/** Comma-separated terms, when `kind` is `terms`. */
	terms?: string;
}

/** The full editor input for building a create/update policy payload. */
export interface PolicyInput {
	displayName: string;
	description?: string;
	rules: EditableRule[];
	/** Catch-all action when no rule matches; null/undefined = none. */
	fallback?: EditableAction | null;
	/** Custom label schemas this policy introduces. */
	labels?: EditableLabel[];
	/** Named label sets this policy detects; rules reference them by name. */
	scopes?: EditableScope[];
	/** Caller-defined recognizers (pattern / terms) this policy adds. */
	matchers?: EditableMatcher[];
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

/** Serialize a list back to the comma-separated form the editor stores. */
export function listToCsv(list: string[]): string {
	return list.join(", ");
}
