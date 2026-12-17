import type {
	ContentDisposition,
	ContentKind,
	HiddenContentPolicy,
} from "@nvisy/sdk/datatypes";

/** The kinds of hidden content a detection can choose for, by what they hold. */
export const HIDDEN_KIND_GROUPS = [
	{
		key: "information",
		kinds: [
			"properties",
			"custom_data",
			"identifier",
			"file_path",
			"printer",
			"application_data",
			"transport",
		],
	},
	{
		key: "collaboration",
		kinds: ["comment", "revision", "annotation", "prior_version"],
	},
	{ key: "unseen", kinds: ["undisplayed", "thumbnail", "unreadable"] },
	{ key: "references", kinds: ["link", "data_connection"] },
] as const satisfies readonly { key: string; kinds: readonly ContentKind[] }[];

/** Every kind a detection can choose for. */
export type ChoosableHiddenKind =
	(typeof HIDDEN_KIND_GROUPS)[number]["kinds"][number];

/** Every kind a detection can choose for, in the groups' order. */
const CHOOSABLE_KINDS: readonly ChoosableHiddenKind[] =
	HIDDEN_KIND_GROUPS.flatMap((group) => group.kinds);

/**
 * The kinds of content a reader sees: always scanned, never hidden content.
 * Every other kind is hidden.
 */
const SHOWN_KINDS: ReadonlySet<ContentKind> = new Set([
	"body",
	"form_field",
	"navigation",
	"alt_text",
]);

/** Whether a kind of content is hidden content (not one a reader sees). */
export const isHiddenKind = (kind: ContentKind): boolean =>
	!SHOWN_KINDS.has(kind);

/**
 * Hidden content that's removed whatever a detection asks: anything that runs,
 * signs, or holds a credential.
 */
export const ALWAYS_STRIPPED_KINDS = [
	"script",
	"macro",
	"action",
	"control",
	"add_in",
	"signature",
	"credential",
] as const satisfies readonly ContentKind[];

/** The engine's own policy: every kind of hidden content removed. */
function stripAllHidden(): HiddenContentPolicy {
	return { default: "strip", kinds: {} };
}

/** What `policy` does with `kind`: its own entry, else the default. */
function dispositionOf(
	policy: HiddenContentPolicy,
	kind: ChoosableHiddenKind,
): ContentDisposition {
	return policy.kinds?.[kind] ?? policy.default ?? "strip";
}

/**
 * Whether `policy` keeps `kind` in the output. A kept kind is scanned like the
 * document's text; one that isn't is removed, outright or after review.
 */
export const keepsKind = (
	policy: HiddenContentPolicy,
	kind: ChoosableHiddenKind,
): boolean => dispositionOf(policy, kind) === "scan";

/**
 * Whether `policy` has a reviewer decide on what it removes (it flags rather
 * than strips), so each item is listed as a finding they can keep.
 */
export function reviewsRemovals(policy: HiddenContentPolicy): boolean {
	return (
		policy.default === "flag" ||
		Object.values(policy.kinds ?? {}).includes("flag")
	);
}

/** How `policy` removes a kind: flagged for review, or stripped. */
const removal = (review: boolean): ContentDisposition =>
	review ? "flag" : "strip";

/** `policy` with `kind` kept or removed. */
export function withKind(
	policy: HiddenContentPolicy,
	kind: ChoosableHiddenKind,
	keep: boolean,
): HiddenContentPolicy {
	const disposition = keep ? "scan" : removal(reviewsRemovals(policy));
	return { ...policy, kinds: { ...policy.kinds, [kind]: disposition } };
}

/** Every kind kept, or every kind removed (reviewed as `policy` reviews). */
export function withEveryKind(
	policy: HiddenContentPolicy,
	keep: boolean,
): HiddenContentPolicy {
	return {
		default: keep ? "scan" : removal(reviewsRemovals(policy)),
		kinds: {},
	};
}

/** `policy` with what it removes reviewed first, or not. */
export function withReview(
	policy: HiddenContentPolicy,
	review: boolean,
): HiddenContentPolicy {
	const swap = (d: ContentDisposition | undefined) =>
		d === "scan" ? d : removal(review);
	return {
		default: swap(policy.default),
		kinds: Object.fromEntries(
			Object.entries(policy.kinds ?? {}).map(([kind, d]) => [kind, swap(d)]),
		),
	};
}

/** How many choosable kinds `policy` keeps. */
export const keptKindCount = (policy: HiddenContentPolicy): number =>
	CHOOSABLE_KINDS.filter((kind) => keepsKind(policy, kind)).length;

/**
 * What `policy` does with every choosable kind, when they all share it: all
 * kept, or all removed. Undefined when some are kept and some aren't.
 */
export function sharedChoice(
	policy: HiddenContentPolicy,
): "keep" | "remove" | undefined {
	const kept = keptKindCount(policy);
	if (kept === 0) return "remove";
	if (kept === CHOOSABLE_KINDS.length) return "keep";
	return undefined;
}

/** Whether two policies do the same with every kind a detection can choose. */
export function sameHiddenPolicy(
	a: HiddenContentPolicy,
	b: HiddenContentPolicy,
): boolean {
	return CHOOSABLE_KINDS.every(
		(kind) => dispositionOf(a, kind) === dispositionOf(b, kind),
	);
}

/** A workspace's hidden-content policy; unset strips it all. */
export const workspaceHiddenPolicy = (
	settings: { hiddenContent?: HiddenContentPolicy } | undefined,
): HiddenContentPolicy => settings?.hiddenContent ?? stripAllHidden();
