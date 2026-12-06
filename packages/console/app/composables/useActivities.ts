import type { ActivityType } from "@nvisy/sdk/datatypes";
import type { MaybeRefOrGetter } from "vue";

/** Server-side filters for the activity log (all optional). */
export interface ActivityFilters {
	/** Keep only these activity types; omit for no type constraint. */
	type?: ActivityType[];
	/** Inclusive date range, `YYYY-MM-DD` (UTC). */
	from?: string;
	to?: string;
}

/**
 * Workspace activity log, backed by `activities.listActivities`. A cursor-
 * paginated, reverse-chronological audit trail (member/file/connection/webhook/
 * invite/workspace events) with a human-readable description and the account
 * that performed each action. Powers the overview's "Recent activity" feed and
 * the analytics logs page.
 *
 * `filters` (reactive) narrows the log server-side by type and/or date range;
 * changing it starts again from the first page.
 */
export function useActivities(options?: {
	pageSize?: number;
	filters?: MaybeRefOrGetter<ActivityFilters>;
}) {
	const { requireContext } = useWorkspaceContext();
	const { saveBlob } = useFileDownload();
	const pageSize = options?.pageSize ?? 20;

	const filters = () => toValue(options?.filters) ?? {};

	// Build the SDK query from the current filters + a cursor. `type` is only sent
	// when non-empty so "all types" stays unconstrained.
	function buildQuery(after?: string) {
		const f = filters();
		return {
			limit: pageSize,
			...(after ? { after } : {}),
			...(f.type?.length ? { type: f.type } : {}),
			...(f.from ? { from: f.from } : {}),
			...(f.to ? { to: f.to } : {}),
		};
	}

	const activitiesQuery = workspaceCursorQuery(
		"activities",
		({ client, workspaceId }, after) =>
			client.activities.listActivities(workspaceId, buildQuery(after)),
		{
			extraKey: () => {
				const f = filters();
				return [pageSize, (f.type ?? []).join(","), f.from ?? "", f.to ?? ""];
			},
		},
	);

	/**
	 * Download the activity log as CSV or JSON, saved under `fileName`. The
	 * optional date range is inclusive, `YYYY-MM-DD` (UTC), and `type` narrows to
	 * specific activity types (e.g. `file.created`); omit each to use the SDK's
	 * defaults (its window, all types).
	 */
	async function exportActivities(
		fileName: string,
		exportOptions: {
			format: "csv" | "json";
			from?: string;
			to?: string;
			type?: ActivityType[];
		},
	): Promise<void> {
		const { client, workspaceId } = requireContext();
		const response = await client.activities.exportActivities(workspaceId, {
			format: exportOptions.format,
			...(exportOptions.type?.length && { type: exportOptions.type }),
			...(exportOptions.from && { from: exportOptions.from }),
			...(exportOptions.to && { to: exportOptions.to }),
		});
		await saveBlob(await response.blob(), fileName);
	}

	return {
		activities: activitiesQuery.items,
		isLoading: activitiesQuery.isLoading,
		error: activitiesQuery.error,
		refresh: activitiesQuery.refresh,
		hasMore: activitiesQuery.hasMore,
		loadMore: activitiesQuery.loadMore,
		isLoadingMore: activitiesQuery.isLoadingMore,
		exportActivities,
	};
}
