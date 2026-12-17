import type {
	ModalityRedactions,
	Policy,
	Predicate,
	TextRedaction,
} from "@nvisy/sdk/datatypes";
import { DEFAULT_FALLBACK } from "./build";
import type {
	AudioRedactionKind,
	EditableAction,
	EditableOperator,
	EditablePredicate,
	EditableRule,
	EditableScope,
	ImageRedactionKind,
	TextRedactionKind,
} from "./model";
import {
	AUDIO_REDACTION_KINDS,
	IMAGE_REDACTION_KINDS,
	TEXT_REDACTION_KINDS,
} from "./model";

/*
 * Reverse mapping (SDK definition → editable model), used when opening the
 * editor on an existing policy. Whatever the editor can't show travels in the
 * model untouched (see model.ts), so a save writes it back as it was. An
 * operator kind the editor doesn't know can't be carried that way, so it makes
 * the policy unreadable instead of being rewritten.
 */

function oneOf<K extends string>(
	kinds: readonly K[],
	kind: string,
	modality: string,
): K {
	const known = kinds.find((k) => k === kind);
	if (!known) throw new Error(`Unsupported ${modality} operator: ${kind}`);
	return known;
}

/** A rule's conditions: the leaves of a top-level `all` (or the lone
 *  predicate) the editor shows, and the rest, kept as they are. */
function predicateToEditable(pred: Predicate): {
	predicates: EditablePredicate[];
	hidden: Predicate[];
} {
	const parts = pred.kind === "all" ? pred.predicates : [pred];
	const predicates: EditablePredicate[] = [];
	const hidden: Predicate[] = [];
	for (const p of parts) {
		if (p.kind === "confidence") {
			predicates.push({ kind: "confidence", min: p.min });
		} else if (p.kind === "label_one_of") {
			predicates.push({ kind: "label_one_of", values: p.labels.join(", ") });
		} else if (p.kind === "tag_one_of") {
			predicates.push({ kind: "tag_one_of", values: p.tags.join(", ") });
		} else if (p.kind === "label_in_scope") {
			predicates.push({ kind: "label_in_scope", values: p.scope });
		} else if (p.kind === "co_ref") {
			predicates.push({ kind: "co_ref", values: p.cluster });
		} else {
			hidden.push(p);
		}
	}
	return { predicates, hidden };
}

function textOpToEditable(op: TextRedaction): EditableOperator {
	return {
		textKind: oneOf<TextRedactionKind>(TEXT_REDACTION_KINDS, op.kind, "text"),
		maskChar: op.kind === "mask" ? op.mask_char : undefined,
		template: op.kind === "replace" ? op.template : undefined,
		keepPrefix:
			op.kind === "mask" || op.kind === "truncate" ? op.keep_prefix : undefined,
		keepSuffix:
			op.kind === "mask" || op.kind === "truncate" ? op.keep_suffix : undefined,
		algorithm:
			op.kind === "hash" || op.kind === "hmac_hash" ? op.algorithm : undefined,
		salt: op.kind === "hash" ? op.salt : undefined,
	};
}

function actionToEditable(action: ModalityRedactions): EditableAction {
	const modalities: EditableAction["modalities"] = {};
	if (action.text) modalities.text = textOpToEditable(action.text);
	if (action.image) {
		const image = action.image;
		modalities.image = {
			imageKind: oneOf<ImageRedactionKind>(
				IMAGE_REDACTION_KINDS,
				image.kind,
				"image",
			),
			sigma: image.kind === "blur" ? image.sigma : undefined,
			blockSize: image.kind === "pixelate" ? image.block_size : undefined,
		};
	}
	if (action.audio) {
		const audio = action.audio;
		modalities.audio = {
			audioKind: oneOf<AudioRedactionKind>(
				AUDIO_REDACTION_KINDS,
				audio.kind,
				"audio",
			),
			hz: audio.kind === "beep" ? audio.hz : undefined,
		};
	}
	if (action.tabular?.kind === "cell") {
		const { textKind, ...params } = textOpToEditable(action.tabular.spec);
		modalities.tabular = { tabularKind: textKind, ...params };
	} else if (action.tabular) {
		modalities.tabular = { tabularKind: action.tabular.kind };
	}
	return { modalities, stored: action };
}

/** The fallback action of a stored policy. */
export function fallbackFromDefinition(policy: Policy): EditableAction {
	return actionToEditable(policy.fallback);
}

/** The fallback a new policy starts with (see {@link DEFAULT_FALLBACK}). */
export const defaultFallback = (): EditableAction =>
	actionToEditable(DEFAULT_FALLBACK);

/** The label scopes of a stored policy. */
export function scopesFromDefinition(policy: Policy): EditableScope[] {
	return (policy.scopes ?? []).map((scope) => ({
		key: crypto.randomUUID(),
		name: scope.name,
		description: scope.description,
		labels: [...scope.labels],
		attribution: scope.attribution,
	}));
}

/** The rules of a stored policy, predicated and table alike. */
export function rulesFromDefinition(policy: Policy): EditableRule[] {
	return (policy.rules ?? []).map((r): EditableRule => {
		const base = {
			key: crypto.randomUUID(),
			id: r.id,
			name: r.name,
			description: r.description,
			attribution: r.attribution,
		};
		const dispatch = r.dispatch;
		if (dispatch.kind === "table") {
			return {
				...base,
				kind: "table",
				entries: dispatch.operators.map((op) => ({
					key: crypto.randomUUID(),
					label: op.label,
					action: actionToEditable(op.action),
				})),
			};
		}
		return {
			...base,
			kind: "predicated",
			...predicateToEditable(dispatch.predicate),
			action: actionToEditable(dispatch.action),
		};
	});
}
