import type { Nvisy } from "@nvisy/sdk";
import type { Repository } from "./types";

/*
 * The server-backed repository: the SDK client's resources. It serves every
 * server workspace, and is the only path on the web; on desktop a local
 * folder-workspace is served by the local repository instead.
 *
 * Because each seam resource is typed as the SDK resource itself, the server
 * implementation is just the client's resources — no adapter layer.
 */

/** Build a server-backed repository over an SDK client. */
export function createServerRepository(client: Nvisy): Repository {
	return {
		policies: client.policies,
		documents: client.documents,
		redactions: client.redactions,
		// Notification settings live on the SDK's `workspaces` resource.
		notificationSettings: client.workspaces,
	};
}
