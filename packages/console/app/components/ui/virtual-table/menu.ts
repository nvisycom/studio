import { type InjectionKey, type Ref, inject, ref } from "vue";

/**
 * Whether a table's filters are drawn inside its Filter menu (as rows) rather
 * than as a toolbar row of dropdowns.
 * Provided by `TableToolbar`.
 */
export const TABLE_FILTER_MENU: InjectionKey<Ref<boolean>> =
	Symbol("table-filter-menu");

/**
 * Whether this filter sits inside a table's Filter menu. Outside any table
 * there's no toolbar to ask, so `fallback` decides.
 */
export function useInFilterMenu(fallback = false): Ref<boolean> {
	return inject(TABLE_FILTER_MENU, ref(fallback));
}

/** A row of a menu-like list: an option, or a filter that opens its own. */
export const MENU_ROW_CLASS =
	"flex h-7 w-full items-center gap-2 rounded-sm px-2 text-left text-[13px] text-foreground hover:bg-muted focus-visible:bg-muted focus-visible:outline-none";

/** The trigger of a filter drawn as a row of the Filter menu. */
export const FILTER_ROW_CLASS = `${MENU_ROW_CLASS} font-normal data-[state=open]:bg-muted`;
