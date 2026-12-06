import type { ActivityPayload } from "@nvisy/sdk/datatypes";
import type { Component } from "vue";
import {
	ClipboardCheck,
	EyeOff,
	FileText,
	Link2,
	Mail,
	ScanSearch,
	Settings2,
	ShieldCheck,
	Users,
	Webhook,
} from "@lucide/vue";

/**
 * An activity's human-readable content, expressed as i18n descriptors so the
 * caller renders it: `t(titleKey)` and `t(messageKey, params)`.
 *
 * Each activity carries an optional, typed {@link ActivityPayload}
 * discriminated by `type`, with the event data under a nested `data` object;
 * this module turns it into copy, so the strings live in one place.
 *
 * `category` is the segment before the first dot of `type` (e.g. `workspace`,
 * `member`, `file`), which the UI uses to group, filter and pick an icon.
 */
export interface ActivityContent {
	titleKey: string;
	messageKey: string;
	params: Record<string, unknown>;
	category: string;
	/** The verb — the last segment of the event `type` (created/updated/…). */
	action: string;
}

// Each category's icon. A category the UI has an icon for also has an
// `activities.category.*` label; an event whose prefix isn't one of these (a
// newer API) falls back to "unknown" so the row doesn't render an unresolved
// i18n key.
const CATEGORY_ICON: Record<string, Component> = {
	workspace: Settings2,
	member: Users,
	invite: Mail,
	connection: Link2,
	webhook: Webhook,
	file: FileText,
	detection: ScanSearch,
	redaction: EyeOff,
	policy: ShieldCheck,
	provider: Settings2,
	review: ClipboardCheck,
};
const KNOWN_CATEGORIES = new Set(Object.keys(CATEGORY_ICON));

/** An activity category's icon; a generic one for a category it doesn't know. */
export function activityIcon(category: string): Component {
	return CATEGORY_ICON[category] ?? Settings2;
}

/**
 * Map an activity payload to its i18n title/message descriptors plus category.
 *
 * Keys live under `activities.events.<camelKey>` in the locale files, with the
 * dots in the event name flattened to a dot-free segment (e.g.
 * `connection.sync.completed` → `connectionSyncCompleted`) so vue-i18n doesn't
 * treat them as path separators. This mirrors the notifications convention.
 *
 * `payload` can be `undefined` on an Activity (stored params didn't decode);
 * callers guard that and only pass a defined payload here.
 */
export function activityContent(payload: ActivityPayload): ActivityContent {
	const type = payload.type as string;
	// The verb is the segment after the last dot (e.g. `detection.completed`
	// → "completed"). Drives the action badge on the activity icon.
	const action = type.slice(type.lastIndexOf(".") + 1);
	return { ...resolveContent(payload), action };
}

function resolveContent(
	payload: ActivityPayload,
): Omit<ActivityContent, "action"> {
	const { type } = payload;
	switch (type) {
		case "workspace.created":
			return content("workspaceCreated", "workspace", payload.data);
		case "workspace.updated":
			return content("workspaceUpdated", "workspace", payload.data);
		case "workspace.deleted":
			return content("workspaceDeleted", "workspace", payload.data);
		case "member.added":
			return content("memberAdded", "member", payload.data);
		case "member.updated":
			return content("memberUpdated", "member", payload.data);
		case "member.deleted":
			return content("memberDeleted", "member", payload.data);
		case "invite.created":
			return content(
				"inviteCreated",
				"invite",
				payload.data,
				payload.data.email ? "message" : "messageGeneric",
			);
		case "invite.accepted":
			return content(
				"inviteAccepted",
				"invite",
				payload.data,
				payload.data.email ? "message" : "messageGeneric",
			);
		case "invite.declined":
			return content(
				"inviteDeclined",
				"invite",
				payload.data,
				payload.data.email ? "message" : "messageGeneric",
			);
		case "invite.canceled":
			return content(
				"inviteCanceled",
				"invite",
				payload.data,
				payload.data.email ? "message" : "messageGeneric",
			);
		case "connection.created":
			return content("connectionCreated", "connection", payload.data);
		case "connection.updated":
			return content("connectionUpdated", "connection", payload.data);
		case "connection.deleted":
			return content("connectionDeleted", "connection", payload.data);
		case "connection.sync.started":
			return content("connectionSyncStarted", "connection", payload.data);
		case "connection.sync.completed":
			return content("connectionSyncCompleted", "connection", payload.data);
		case "connection.sync.failed":
			return content("connectionSyncFailed", "connection", payload.data);
		case "webhook.created":
			return content("webhookCreated", "webhook", payload.data);
		case "webhook.updated":
			return content("webhookUpdated", "webhook", payload.data);
		case "webhook.deleted":
			return content("webhookDeleted", "webhook", payload.data);
		case "document.created":
			return content("fileCreated", "file", payload.data);
		case "document.updated":
			return content("fileUpdated", "file", payload.data);
		case "document.deleted":
			return content("fileDeleted", "file", payload.data);
		case "detection.started":
			return content("detectionStarted", "detection", payload.data);
		case "detection.completed":
			return content("detectionCompleted", "detection", payload.data);
		case "detection.failed":
			return content("detectionFailed", "detection", payload.data);
		case "redaction.created":
			return content("redactionCreated", "redaction", payload.data);
		case "policy.created":
			return content("policyCreated", "policy", payload.data);
		case "policy.updated":
			return content("policyUpdated", "policy", payload.data);
		case "policy.deleted":
			return content("policyDeleted", "policy", payload.data);
		case "provider.created":
			return content("providerCreated", "provider", payload.data);
		case "provider.updated":
			return content("providerUpdated", "provider", payload.data);
		case "provider.deleted":
			return content("providerDeleted", "provider", payload.data);
		case "review.opened":
			return content("reviewOpened", "review", payload.data);
		case "review.reopened":
			return content("reviewReopened", "review", payload.data);
		case "review.renamed":
			return content("reviewRenamed", "review", payload.data);
		case "review.deleted":
			return content("reviewDeleted", "review", payload.data);
		case "review.submitted":
			return content("reviewSubmitted", "review", payload.data);
		case "review.changes_requested":
			return content("reviewChangesRequested", "review", payload.data);
		case "review.approved":
			return content("reviewApproved", "review", payload.data);
		case "review.assigned":
			return content("reviewAssigned", "review", payload.data);
		case "review.unassigned":
			return content("reviewUnassigned", "review", payload.data);
		case "review.comment.created":
			return content("reviewCommentCreated", "review", payload.data);
		// Version skew: a deployed API newer than this bundle can emit a `type`
		// the pinned SDK union doesn't cover. Fall back to a generic entry so the
		// row still renders. `type` is narrowed to `never` here (all known cases
		// handled), so widen it back to string to read the runtime value. Only
		// keep the prefix as the category when it's one we have a label for;
		// otherwise use "unknown" so the UI never shows an unresolved key.
		default: {
			const unknownType = type satisfies never as string;
			const prefix = unknownType.split(".")[0] ?? "";
			const category = KNOWN_CATEGORIES.has(prefix) ? prefix : "unknown";
			return content("unknown", category, { type: unknownType });
		}
	}
}

function content(
	key: string,
	category: string,
	params: Record<string, unknown>,
	message = "message",
): Omit<ActivityContent, "action"> {
	return {
		titleKey: `activities.events.${key}.title`,
		messageKey: `activities.events.${key}.${message}`,
		params,
		category,
	};
}

// A quiet accent dot, not an alert: desaturated and low-opacity in light mode so
// it sits behind the icon, a touch brighter (but still restrained) in dark mode
// where it needs to read against the dark surface. Color carries the meaning —
// green = additive/success, red = removal/failure, amber = change, blue = an
// operation in motion, muted = neutral/unknown; the row's message spells out the verb.
const ACTION_COLOR: Record<string, string> = {
	created: "bg-emerald-600/50 dark:bg-emerald-500/60",
	added: "bg-emerald-600/50 dark:bg-emerald-500/60",
	accepted: "bg-emerald-600/50 dark:bg-emerald-500/60",
	completed: "bg-emerald-600/50 dark:bg-emerald-500/60",
	updated: "bg-amber-600/50 dark:bg-amber-500/60",
	deleted: "bg-red-700/50 dark:bg-red-500/60",
	failed: "bg-red-700/50 dark:bg-red-500/60",
	declined: "bg-red-700/50 dark:bg-red-500/60",
	canceled: "bg-muted-foreground/40 dark:bg-muted-foreground/60",
	started: "bg-blue-600/50 dark:bg-blue-500/60",
	analyzed: "bg-blue-600/50 dark:bg-blue-500/60",
	triggered: "bg-blue-600/50 dark:bg-blue-500/60",
};

/** Background color class for an activity action's badge dot (muted if unknown). */
export function activityActionColor(action: string): string {
	return ACTION_COLOR[action] ?? "bg-muted-foreground";
}
