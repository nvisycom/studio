/** An invite code's link on the join page of the console at `origin`. */
export function inviteUrl(origin: string, code: string): string {
	return new URL(`/join/${code}`, origin).toString();
}
