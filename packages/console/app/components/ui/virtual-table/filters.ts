import type { Component } from "vue";

/** One choice in a server-backed table filter. Counts must cover the full query. */
export interface TableFilterOption {
	value: string;
	label: string;
	description?: string;
	icon?: Component;
	avatarUrl?: string;
	avatarName?: string;
	count?: number;
}

/** Reusable filter UI; callers translate the model into their API query. */
export interface TableFilterField {
	key: string;
	label: string;
	allLabel: string;
	options: TableFilterOption[];
	defaultValue?: string;
	searchPlaceholder?: string;
	emptyLabel?: string;
	loading?: boolean;
}

/** Sorting is controlled by the caller, so cursor-paginated data sorts globally. */
export interface VirtualTableSort {
	key: string;
	direction: "asc" | "desc";
}
