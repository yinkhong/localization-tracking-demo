# Widget Studio review

Open **Dashboards → Widget Studio**. The starter layout contains editable request-status donuts, a monthly account bar chart, prioritized and overdue tables, a monthly stacked chart, an account/file-count trend, and a year-to-date view. They are examples of the same widget editor, not hard-coded chart types. **Load sample data** switches to fictional records without writing them into the tracker.

Choose a widget's **Settings** or **Filters**, or use **Add widget**. Pick a tracker database (Requests, Files, Tasks, Work Sessions, Quality Reports, or Audio Output). Choose a layout, category property, optional series property, and count/sum/average. Configure date, number, text, select, or yes/no filters for the selected source. Clauses can match all or any. Relative date rules include today, before today, this month, this year, and last seven days; you can also use explicit dates.

The editor previews values before Save. Table widgets have their own columns and sort. Bar and line widgets have category sort, palette, reference line, and running totals for additive values. Donuts show nonnegative additive shares. Change a widget's source to clear properties and filters that belonged to the previous source. Widget layouts and edited filters are saved by demo profile in the browser. Existing Notion databases are not imported or synchronized.

“Request file count” uses the declared request total where available. “Registered files” counts the distinct file records visible to the profile. To count files based on their own completion dates, choose the Files or Audio Output source rather than summing request counts by request creation date. Missing numeric values do not become zero. Quality reports are not a count of confirmed defects.

Test with `node --test tests/widget-studio-model.test.mjs` and a static build served to `node tests/widget-studio.browser.cjs <url>` (Playwright; optional CHROMIUM executable).

## Edit the dashboard layout

Select **Edit layout** to unlock a widget’s Filters and Settings. Drag its grip and release at the highlighted insertion edge of another widget. **Insert after** creates a new widget immediately after that card; use **Insert at beginning** for the first position. Duplicate inserts a copy directly after the original.

Drag the lower-right corner to change a widget’s width and height. Width snaps to the grid; narrow screens use fewer columns and retain the stored desktop width. In Settings, set a width and optional height directly, or focus the move/resize handle and use its arrow keys. Escape cancels a drag or resize. Select **Done editing** to lock the layout; order and dimensions persist in the browser. Charts use the [D3 Category10 palette](https://d3js.org/d3-scale-chromatic/categorical#schemeCategory10).

Verification: `node --test tests/widget-layout.test.mjs` plus `node tests/widget-layout.browser.cjs <url>` with Playwright. The browser test covers real pointer drag and resize, insertion at a selected position, keyboard movement, locked mode, reload, mobile layout, and Category10 marks.

Widget edit controls require the Admin or Superadmin access level as well as Edit layout mode. The demo intentionally separates this access level from the Manager/PM/Operator role selector. These controls still run in a browser-only prototype, not a production authentication system. The demo's Alex profile has Admin access; other sample profiles can view reports without editing them. Card headers show only the database name below the widget title.

The desktop sidebar starts pinned. Collapse it to an icons-only rail. Hovering over the rail (or focusing it by keyboard) reveals labels over the page without changing chart widths. Pinning it open is the only expansion that reduces the content width. Mobile keeps the navigation drawer. The browser remembers the desktop state.
