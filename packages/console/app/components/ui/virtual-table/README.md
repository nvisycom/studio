# VirtualTable

Shared Vue/TanStack table for cursor-paginated data. Rows, queries, filters,
permissions, and mutations belong to the caller. The component owns the
interaction and presentation: virtualized rows, selection, row actions, column
visibility and widths, row density, and the toolbar around them.

## Layout

`variant` places the table:

- `page` (default) runs edge to edge in the content panel. Its toolbar is
  teleported into the app header (beside the page's category and tabs), and
  filters always fold behind one Filter button there.
- `inset` boxes a table nested in a page (a dialog, a panel). Its toolbar is a
  row of its own above the table; filters sit inline when the table is at least
  768px wide and fold behind the Filter button below that.

The footer counts the loaded rows (never a server total) and offers to clear
the selection.

## Columns

Columns take `key`, `header`, `width`, `align`, and a typed `cell` renderer
(`text`, `primary`, `badge`, `avatar`, `status`, or `custom`, which renders the
`#cell-<key>` slot). `hideable`, `resizable`, `minWidth`, and `maxWidth` tune a
column; width bounds are pixels. Set `hideable: false` for a primary column.

The Display menu toggles columns and switches comfortable/compact density;
`v-model:hidden-columns`, `v-model:column-widths`, and `v-model:density` expose
that state when the caller wants to keep it. At least one data column stays
visible. Headers resize by pointer or keyboard (Left/Right, Home or a
double-click to reset).

## Toolbar slots

- `#toolbar-search`: a bounded search input (`TableSearch`).
- `#toolbar-filters`: the table's filters, built from `FilterOptions` (one
  value), `FilterChoices` (several, searchable), `FilterSeparator`, or a
  control that reads `useInFilterMenu()` to draw itself as a row of the Filter
  menu. Set `activeFilterCount` for the Filter button's count and handle
  `reset-filters` to clear them.
- `#display-options`: extra entries at the top of the Display menu, such as
  ordering.
- `#toolbar-actions`: actions beside Display, such as Invite or Export.

`#empty-action` adds a call to action under the `empty` state, such as creating
the first item. With a filter set, an empty table says nothing matches and
offers "Reset filters" itself; pass `error` and handle `retry`, and a failed
load shows in place of the rows with a retry.

## Selection, actions, and keyboard

`selection` (a `useSelection`) adds the leading checkbox column; `isSelectable`
guards rows. `rowActions` adds the trailing menu and the right-click menu;
`bulkAction` replaces it when the right-clicked row is part of a multi-row
selection.

Arrow keys, Home, and End move focus across the virtualized rows. Space toggles
the focused row's selection; Enter or a double-click emits `row-dblclick`. A
click emits `row-click` (and toggles selection when there is one). Nested
controls keep their own keys.

## Scrolling and paging

The viewport owns scrolling and the sticky header. `maxHeight` caps a table in a
growing layout; otherwise it fills its bounded flex parent. Rows are measured
as they render, so multiline custom cells size correctly; `rowHeight` overrides
the density estimate.

Near the end of the scroll the table emits `load-more`; the caller loads its
next page when it has one and isn't already loading. `loading` shows a spinner
in place of the rows while keeping the toolbar mounted.
