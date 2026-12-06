import type {
	CreateWorkspaceReview,
	CursorPagination,
	WorkspaceReview,
	WorkspaceReviewsQuery,
} from "@nvisy/sdk/datatypes";

// The review resources a mutation can stale: the workspace queue (`useReviews`),
// the per-document list (`useDocumentReviews`), and the open review's detail
// (`useReview`, which holds status + assignees). Every review mutation
// invalidates all three, so a change shows wherever it's rendered without a
// reload.
const REVIEW_RESOURCES = ["reviews", "document-reviews", "review"];

/** Approving needs a redaction to endorse, and the document has none yet. */
export class NoRedactionToApproveError extends Error {
	constructor() {
		super("The document has no redaction to approve.");
		this.name = "NoRedactionToApproveError";
	}
}

/**
 * The redaction a review's existing approvals converge on: the one most
 * approvals name, ties going to the most recently approved. Undefined when no
 * one has approved yet.
 */
function leadingApproval(review: WorkspaceReview): string | undefined {
	const tally = new Map<string, { count: number; latest: string }>();
	for (const { redactionId, approvedAt } of review.approvals) {
		const entry = tally.get(redactionId) ?? { count: 0, latest: "" };
		entry.count++;
		if (approvedAt > entry.latest) entry.latest = approvedAt;
		tally.set(redactionId, entry);
	}
	let best: { id: string; count: number; latest: string } | undefined;
	for (const [id, { count, latest }] of tally) {
		if (
			!best ||
			count > best.count ||
			(count === best.count && latest > best.latest)
		)
			best = { id, count, latest };
	}
	return best?.id;
}

/**
 * Document-review operations for the active workspace.
 *
 * A review is a first-class entity: a named discussion on a document with its
 * assignees (0..N reviewers) and an approval lifecycle `draft → in_review →
 * changes_requested | partially_approved → approved`, where approvals endorse
 * one redaction of the document. This composable covers the review queue
 * (filtered by assignee / status / document), plus creating, assigning,
 * submitting, approving, requesting changes, reopening, and deleting a review.
 *
 * `query` filters the queue (by `assignee` account id, `reviewStatus`, or
 * `documentId`) and paginates it — pass `assignee` to scope to one reviewer.
 * A `null` query fetches nothing, for a caller still waiting on its filter.
 */
export function useReviews(
	query?: MaybeRef<
		(CursorPagination & WorkspaceReviewsQuery) | undefined | null
	>,
) {
	const { requireContext, currentWorkspaceId, enabled } = useWorkspaceContext();

	const reviewsQuery = workspaceQuery(
		"reviews",
		({ client, workspaceId }) =>
			client.reviews.listReviews(workspaceId, toValue(query) ?? undefined),
		{
			enabled: () => enabled() && toValue(query) !== null,
			// A `null` query keys apart from the unfiltered one, so it never
			// shows that list's cached pages.
			key: () => [
				"reviews",
				currentWorkspaceId.value,
				toValue(query) === null ? null : JSON.stringify(toValue(query) ?? {}),
			],
			staleTime: 0,
		},
	);

	// Accumulate further pages beyond the first (the base query owns page one).
	const { items, hasMore, loadMore, isLoadingMore } = useCursorPagination(
		reviewsQuery.data,
		(after) => {
			const { client, workspaceId } = requireContext();
			return client.reviews.listReviews(workspaceId, {
				...toValue(query),
				after,
			});
		},
	);
	const reviews = computed<WorkspaceReview[]>(() => items.value);

	// Open a review on a document (optionally with a purpose/audience label).
	const createReviewMutation = workspaceMutation(
		(
			{ client, workspaceId },
			{
				documentId,
				review,
			}: { documentId: string; review: CreateWorkspaceReview },
		) => client.reviews.createForDocument(workspaceId, documentId, review),
		{ invalidates: REVIEW_RESOURCES },
	);

	// Add a reviewer to a review (a review can have several).
	const assignReviewerMutation = workspaceMutation(
		(
			{ client, workspaceId },
			{ reviewId, accountId }: { reviewId: string; accountId: string },
		) => client.reviews.assignReviewer(workspaceId, reviewId, accountId),
		{ invalidates: REVIEW_RESOURCES },
	);

	// Remove a reviewer from a review.
	const unassignReviewerMutation = workspaceMutation(
		(
			{ client, workspaceId },
			{ reviewId, accountId }: { reviewId: string; accountId: string },
		) => client.reviews.unassignReviewer(workspaceId, reviewId, accountId),
		{ invalidates: REVIEW_RESOURCES },
	);

	// Submit a draft review for review (→ in_review).
	const submitReviewMutation = workspaceMutation(
		({ client, workspaceId }, reviewId: string) =>
			client.reviews.submitReview(workspaceId, reviewId),
		{ invalidates: REVIEW_RESOURCES },
	);

	// Approve a review (→ approved, or partially_approved while approvals are in).
	// An approval endorses one redaction of the review's document, and the review
	// settles once enough approvals name the same one. So join the redaction other
	// reviewers already endorsed; with none yet, endorse the document's most recent
	// redaction. A document with no redaction can't be approved.
	const approveReviewMutation = workspaceMutation(
		async ({ client, workspaceId }, reviewId: string) => {
			const review = await client.reviews.getReview(workspaceId, reviewId);
			let redactionId = leadingApproval(review);
			if (!redactionId) {
				const { items } = await client.redactions.listRedactions(workspaceId, {
					documentId: review.documentId,
					limit: 1,
				});
				redactionId = items[0]?.id;
			}
			if (!redactionId) throw new NoRedactionToApproveError();
			return client.reviews.approveReview(workspaceId, reviewId, {
				redactionId,
			});
		},
		// Also the document's redactions: the approved one becomes the output.
		{ invalidates: [...REVIEW_RESOURCES, "document-redactions"] },
	);

	// Request changes on a review (→ changes_requested).
	const requestChangesMutation = workspaceMutation(
		({ client, workspaceId }, reviewId: string) =>
			client.reviews.requestChanges(workspaceId, reviewId),
		{ invalidates: REVIEW_RESOURCES },
	);

	// Reopen a settled review (→ back to in_review).
	const reopenReviewMutation = workspaceMutation(
		({ client, workspaceId }, reviewId: string) =>
			client.reviews.reopenReview(workspaceId, reviewId),
		{ invalidates: REVIEW_RESOURCES },
	);

	// Delete a review (removes it and its discussion from the document).
	const deleteReviewMutation = workspaceMutation(
		({ client, workspaceId }, reviewId: string) =>
			client.reviews.deleteReview(workspaceId, reviewId),
		{ invalidates: REVIEW_RESOURCES },
	);

	return {
		// The review queue (filtered by `query`).
		reviews,
		total: computed(() => reviewsQuery.data.value?.total ?? null),
		hasMore,
		loadMore,
		isLoadingMore,
		isLoading: reviewsQuery.isLoading,
		error: reviewsQuery.error,
		refresh: reviewsQuery.refresh,

		// Open a review on a document.
		createReview: createReviewMutation.mutate,
		createReviewAsync: createReviewMutation.mutateAsync,
		isCreating: createReviewMutation.isLoading,

		// Add a reviewer to a review.
		assignReviewer: assignReviewerMutation.mutate,
		assignReviewerAsync: assignReviewerMutation.mutateAsync,
		isAssigning: assignReviewerMutation.isLoading,
		assignError: assignReviewerMutation.error,

		// Remove a reviewer from a review.
		unassignReviewer: unassignReviewerMutation.mutate,
		unassignReviewerAsync: unassignReviewerMutation.mutateAsync,
		isUnassigning: unassignReviewerMutation.isLoading,

		// Submit a draft for review (→ in_review).
		submitReview: submitReviewMutation.mutate,
		submitReviewAsync: submitReviewMutation.mutateAsync,
		isSubmitting: submitReviewMutation.isLoading,

		// Approve a review.
		approveReview: approveReviewMutation.mutate,
		approveReviewAsync: approveReviewMutation.mutateAsync,
		isApproving: approveReviewMutation.isLoading,

		// Request changes on a review.
		requestChanges: requestChangesMutation.mutate,
		requestChangesAsync: requestChangesMutation.mutateAsync,
		isRequestingChanges: requestChangesMutation.isLoading,

		// Reopen a settled review.
		reopenReview: reopenReviewMutation.mutate,
		reopenReviewAsync: reopenReviewMutation.mutateAsync,
		isReopening: reopenReviewMutation.isLoading,

		// Delete a review.
		deleteReview: deleteReviewMutation.mutate,
		deleteReviewAsync: deleteReviewMutation.mutateAsync,
		isDeleting: deleteReviewMutation.isLoading,
	};
}

/**
 * The reviews on a single document (most recent first), each with its assignee
 * and status. A document can carry more than one review.
 */
export function useDocumentReviews(documentId: MaybeRef<string>) {
	const { currentWorkspaceId } = useWorkspaceContext();

	const q = workspaceQuery<WorkspaceReview[]>(
		"document-reviews",
		({ client, workspaceId }) =>
			client.reviews.listForDocument(workspaceId, toValue(documentId)),
		{
			key: () => [
				"document-reviews",
				currentWorkspaceId.value,
				toValue(documentId),
			],
			// No document selected yet — don't query with an empty id.
			enabled: () => !!toValue(documentId),
			staleTime: 0,
		},
	);

	return {
		reviews: computed(() => q.data.value ?? []),
		isLoading: q.isLoading,
		error: q.error,
		refresh: q.refresh,
	};
}
