import { NvisyApiError, NvisyError } from "@nvisy/sdk";

/**
 * Resolve a user-facing message from an unknown thrown value, falling back to
 * the provided default for non-Error rejections.
 */
export function getErrorMessage(err: unknown, fallback: string): string {
	if (err instanceof NvisyApiError) {
		return err.message;
	}
	if (err instanceof Error) {
		return err.message;
	}
	return fallback;
}

/**
 * Whether a thrown value is the API's "payload too large" (HTTP 413) — the
 * server rejecting an upload over its size cap. The authoritative check behind
 * the client's own soft pre-check, which can be stale or absent.
 */
export function isPayloadTooLarge(err: unknown): boolean {
	return err instanceof NvisyApiError && err.statusCode === 413;
}

/**
 * The statuses a gateway in front of the API (the dev proxy, a load balancer)
 * answers with itself when the API behind it isn't there: down, restarting, or
 * still starting.
 */
export const GATEWAY_STATUSES: ReadonlySet<number> = new Set([502, 503, 504]);

/**
 * Whether a thrown value means the server isn't there, rather than that it
 * answered with an error: nothing answered (the SDK turns a failed request into
 * a plain `NvisyError`), or a gateway answered for it. A request that waits it
 * out may succeed once the server is back.
 */
export function isUnreachable(err: unknown): boolean {
	if (err instanceof NvisyApiError) return GATEWAY_STATUSES.has(err.statusCode);
	return err instanceof NvisyError;
}
