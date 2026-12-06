import type { Nvisy } from "@nvisy/sdk";
import type {
	EntryKey,
	UseMutationOptions,
	UseQueryOptions,
	UseQueryReturn,
} from "@pinia/colada";
import type { Repository } from "#console/repositories/types";
import type { CursorPage } from "#console/utils/pagination";

/**
 * Shared plumbing for the workspace-scoped data composables: the SDK client or
 * the repository, the active workspace, and the guard, query key and
 * invalidation every one of them needs, so each composable reads as just its
 * resource calls.
 */

/**
 * What a client-backed call needs: the SDK client and the active workspace.
 * Needs a session, so only a server workspace reaches it.
 */
export interface WorkspaceContext {
	client: Nvisy;
	workspaceId: string;
}

/**
 * What a repository-backed call needs: the workspace's data source (the server,
 * or the desktop's local store) and the workspace. Needs no session.
 */
export interface RepositoryContext {
	repository: Repository;
	workspaceId: string;
}

/** A query key scoped to a workspace: `[resource, workspaceId, ...extra]`. */
export function workspaceKey(
	resource: string,
	workspaceId: string | null,
	...extra: EntryKey[number][]
): EntryKey {
	return [resource, workspaceId, ...extra];
}

/**
 * The active workspace, resolved for a call: the client- or repository-backed
 * context, each throwing one canonical error when it can't be had, and whether
 * a query may run at all.
 */
export function useWorkspaceContext() {
	const { $nvisyClient } = useNuxtApp();
	const { currentWorkspaceId } = useWorkspaces();
	const { repository } = useRepository();

	function requireContext(): WorkspaceContext {
		const client = $nvisyClient.value;
		const workspaceId = currentWorkspaceId.value;
		if (!client) throw new Error("Not authenticated");
		if (!workspaceId) throw new Error("No workspace selected");
		return { client, workspaceId };
	}

	function requireRepository(): RepositoryContext {
		const repo = repository.value;
		const workspaceId = currentWorkspaceId.value;
		if (!repo) throw new Error("No data source available");
		if (!workspaceId) throw new Error("No workspace selected");
		return { repository: repo, workspaceId };
	}

	/**
	 * Whether a data source and a workspace are both resolved. A local
	 * workspace's repository needs no session, so this doesn't ask for one.
	 */
	const enabled = () => !!repository.value && !!currentWorkspaceId.value;

	return {
		requireContext,
		requireRepository,
		enabled,
		currentWorkspaceId,
	};
}

/** Options for a workspace-scoped query, beyond its resource and fetcher. */
type ScopedQueryOptions<T> = Omit<
	Partial<UseQueryOptions<T>>,
	"key" | "query" | "enabled"
> & {
	/** Key segments after the workspace id, such as the list's filters. */
	extraKey?: () => EntryKey;
	/** A condition to fetch on, on top of a workspace being resolved. */
	enabled?: () => boolean;
};

/** Options for a workspace-scoped cursor query. */
interface ScopedCursorQueryOptions {
	/** Key segments after the workspace id, such as the list's filters. */
	extraKey?: () => EntryKey;
	/** A condition to fetch on, on top of a workspace being resolved. */
	enabled?: () => boolean;
	staleTime?: number;
}

/**
 * A `useQuery` scoped to the active workspace. Its key is
 * `[resource, workspaceId, ...extraKey]`, it runs once a workspace is resolved
 * and `enabled` (if given) holds, and the fetcher gets the client-backed
 * context.
 */
export function workspaceQuery<T>(
	resource: string,
	fetch: (ctx: WorkspaceContext) => Promise<T>,
	options?: ScopedQueryOptions<T>,
): UseQueryReturn<T> {
	const context = useWorkspaceContext();
	return scopedQuery(resource, context, context.requireContext, fetch, options);
}

/**
 * A {@link workspaceQuery} whose fetcher gets the repository-backed context, so
 * it reads the local store for a local workspace and the server otherwise.
 */
export function repositoryQuery<T>(
	resource: string,
	fetch: (ctx: RepositoryContext) => Promise<T>,
	options?: ScopedQueryOptions<T>,
): UseQueryReturn<T> {
	const context = useWorkspaceContext();
	return scopedQuery(
		resource,
		context,
		context.requireRepository,
		fetch,
		options,
	);
}

/**
 * A cursor-paged list ({@link useCursorQuery}) scoped to the active workspace,
 * keyed and enabled as {@link workspaceQuery}; the fetcher gets the
 * client-backed context and the cursor.
 */
export function workspaceCursorQuery<P extends CursorPage<unknown>>(
	resource: string,
	fetchPage: (ctx: WorkspaceContext, after: string | undefined) => Promise<P>,
	options?: ScopedCursorQueryOptions,
) {
	const context = useWorkspaceContext();
	return scopedCursorQuery(
		resource,
		context,
		context.requireContext,
		fetchPage,
		options,
	);
}

/** A {@link workspaceCursorQuery} whose fetcher gets the repository-backed context. */
export function repositoryCursorQuery<P extends CursorPage<unknown>>(
	resource: string,
	fetchPage: (ctx: RepositoryContext, after: string | undefined) => Promise<P>,
	options?: ScopedCursorQueryOptions,
) {
	const context = useWorkspaceContext();
	return scopedCursorQuery(
		resource,
		context,
		context.requireRepository,
		fetchPage,
		options,
	);
}

type Context = ReturnType<typeof useWorkspaceContext>;

function scopedKey(
	resource: string,
	context: Context,
	extraKey: (() => EntryKey) | undefined,
) {
	return () =>
		workspaceKey(
			resource,
			context.currentWorkspaceId.value,
			...(extraKey?.() ?? []),
		);
}

function scopedQuery<C, T>(
	resource: string,
	context: Context,
	resolve: () => C,
	fetch: (ctx: C) => Promise<T>,
	options: ScopedQueryOptions<T> = {},
): UseQueryReturn<T> {
	const { extraKey, enabled, ...rest } = options;
	return useQuery<T>({
		key: scopedKey(resource, context, extraKey),
		query: () => fetch(resolve()),
		...rest,
		enabled: () => context.enabled() && (enabled?.() ?? true),
	});
}

function scopedCursorQuery<C, P extends CursorPage<unknown>>(
	resource: string,
	context: Context,
	resolve: () => C,
	fetchPage: (ctx: C, after: string | undefined) => Promise<P>,
	options: ScopedCursorQueryOptions = {},
) {
	return useCursorQuery<P>({
		key: scopedKey(resource, context, options.extraKey),
		page: (after) => fetchPage(resolve(), after),
		enabled: () => context.enabled() && (options.enabled?.() ?? true),
		staleTime: options.staleTime,
	});
}

/** Options for {@link workspaceMutation}. Mirrors colada's hooks, ctx-aware. */
interface WorkspaceMutationOptions<T, V> {
	/**
	 * Resource name(s) whose workspace-scoped queries to mark stale on success.
	 *
	 * This goes through the query cache by key ({@link workspaceKey}), not a
	 * specific query instance: the mutation may run from a page that never
	 * subscribed to the list (e.g. creating a policy from the templates page),
	 * and marking the cached entry stale makes the next page to show it refetch,
	 * whoever mutated.
	 */
	invalidates?: string | string[];
	onMutate?: UseMutationOptions<T, V>["onMutate"];
	onSuccess?: UseMutationOptions<T, V>["onSuccess"];
	onSettled?: UseMutationOptions<T, V>["onSettled"];
	onError?: UseMutationOptions<T, V>["onError"];
}

/**
 * A `useMutation` scoped to the active workspace. The mutator receives the
 * client-backed context and the mutation variables. Pass `invalidates`
 * (resource name[s]) to mark the matching workspace-scoped queries stale on
 * success; the optimistic lifecycle hooks pass straight through.
 */
export function workspaceMutation<T, V = void>(
	mutate: (ctx: WorkspaceContext, variables: V) => Promise<T>,
	options: WorkspaceMutationOptions<T, V> = {},
) {
	const { requireContext } = useWorkspaceContext();
	return scopedMutation(requireContext, mutate, options);
}

/**
 * A {@link workspaceMutation} whose mutator gets the repository-backed context,
 * so it needs no session.
 */
export function repositoryMutation<T, V = void>(
	mutate: (ctx: RepositoryContext, variables: V) => Promise<T>,
	options: WorkspaceMutationOptions<T, V> = {},
) {
	const { requireRepository } = useWorkspaceContext();
	return scopedMutation(requireRepository, mutate, options);
}

/**
 * The mutation both helpers build. The workspace is resolved when the mutation
 * starts, and what it marks stale is that workspace's, even if another opens
 * before it finishes.
 */
function scopedMutation<C extends { workspaceId: string }, T, V>(
	resolve: () => C,
	mutate: (ctx: C, variables: V) => Promise<T>,
	options: WorkspaceMutationOptions<T, V>,
) {
	const queryCache = useQueryCache();
	const { invalidates, ...hooks } = options;
	const resources =
		invalidates == null
			? []
			: Array.isArray(invalidates)
				? invalidates
				: [invalidates];

	return useMutation<T, V>({
		async mutation(variables: V) {
			const ctx = resolve();
			const result = await mutate(ctx, variables);
			for (const resource of resources) {
				queryCache.invalidateQueries({
					key: workspaceKey(resource, ctx.workspaceId),
				});
			}
			return result;
		},
		...hooks,
	});
}
