# VirtualTable

Shared Vue/TanStack table for cursor-paginated data. Rows, queries, permissions,
and mutations belong to the caller. The component owns the reusable interaction
and presentation controls.

The default View menu controls column visibility and comfortable/compact row
density. Headers support pointer and keyboard resizing. At least one data column
stays visible; selection and action columns stay available. `showToolbar` and
`showFooter` can disable the built-in chrome in embedded tables.

## Columns and controlled state

Columns retain the existing `key`, `header`, `width`, `align`, and `cell` API.
Additional column options are `sortable`, `hideable`, `resizable`, `minWidth`, and
`maxWidth`. Width bounds are pixels. Set `hideable: false` for a primary column.

The optional models are:

- `v-model:hidden-columns`: hidden column keys.
- `v-model:column-widths`: pixel widths keyed by column key.
- `v-model:density`: `comfortable` or `compact`.
- `v-model:sort`: `{ key, direction: 'asc' | 'desc' }` or `null`.
- `v-model:filters`: selected filter values keyed by field key.
- `v-model:active-row-id`: the open row-details id or `null`.

Sort controls cycle ascending, descending, then unsorted. They emit state;
**the caller must apply sorting to its query**. The component never sorts just
the loaded page of a server-paginated dataset. Likewise, filter controls emit
values for the caller to translate into its API query. Persisting models in the
URL or storing per-table view preferences is the caller's choice.

```vue
<VirtualTable
  v-model:filters="filters"
  v-model:sort="sort"
  :rows="rows"
  :columns="columns"
  :filter-fields="[
    {
      key: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: [
        { value: 'draft', label: 'Draft' },
        { value: 'approved', label: 'Approved' },
      ],
    },
  ]"
  :has-more="hasMore"
  :loading-more="isLoadingMore"
  @load-more="loadMore"
/>
```

Filter options can provide a description, icon, avatar, and count. Counts must
come from a full-query aggregate; the component does not invent facet totals
from loaded rows. A field can supply `defaultValue` (otherwise `all`), search and
empty-state labels, and loading state. Clearing a field removes its model key.

Use `#toolbar-search` for a bounded search input (`TableSearch` is provided),
`#toolbar-filters` for query/filter/sort controls, and `#toolbar-actions` for
export or other controls beside View. These slots share one toolbar row.
Filters collapse into a popover when the table container is narrower than 768px.
`#toolbar` remains available for miscellaneous inline content. Page actions such
as Invite or Create belong above the table.

For caller-owned filters, set `activeFilterCount` and handle `reset-filters`.
Use `loading` to keep toolbar inputs mounted while refreshing table data, and
`#footer="{ loaded, selected }"` for a custom footer.

## Row details and keyboard use

Provide `#row-details="{ row, close }"` to enable the shared detail sheet.
`detailsTitle` optionally derives its title from the row. The sheet opens on a
row double-click or Enter, and its previous/next controls move through loaded
rows. Alt+Up and Alt+Down work inside the sheet; Escape closes it. The existing
`row-dblclick` event still fires.

Arrow keys, Home, and End move row focus across virtualized rows. Space toggles
selection when the focused row is selectable. Nested controls retain their own
keyboard interactions. Resize handles support Left/Right, Home to reset, and
double-click to reset. The selected-row count offers a clear-selection action.

## Scrolling and pagination

The viewport owns scrolling and sticky headers. `maxHeight` caps embedded tables;
otherwise the component fills its bounded flex parent. The virtualizer measures
rendered rows, including multiline custom cells, and retains stable row ids.

Pass `hasMore` and `loadingMore` to gate paging and show its loading indicator.
Omitting `hasMore` retains the existing `load-more` event behavior for legacy
callers. Footer counts describe loaded rows, rather than claiming a server total.
An explicit `rowHeight` overrides the density estimate.
