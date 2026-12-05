/**
 * A header pill tab: a small rounded tab, outlined and filled when active.
 * Shared by `HeaderTabs` (value tabs) and `SectionTabs` (route tabs) so the
 * two read the same.
 */
export function pillTabClass(active: boolean): string[] {
	return [
		"flex h-[1.625rem] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs",
		active
			? "border-border bg-muted/60 text-foreground"
			: "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
	];
}
