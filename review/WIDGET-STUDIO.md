# Widget Studio review

Open **Dashboards → Widget Studio**. The starter layout contains editable request-status donuts, a monthly account bar chart, prioritized and overdue tables, a monthly stacked chart, an account/file-count trend, and a year-to-date view. They are examples of the same widget editor, not hard-coded chart types. **Load sample data** switches to fictional records without writing them into the tracker.

Choose a widget's **Settings** or **Filters**, or use **Add widget**. Pick a tracker database (Requests, Files, Tasks, Work Sessions, Quality Reports, or Audio Output). Choose a layout, category property, optional series property, and count/sum/average. Configure date, number, text, select, or yes/no filters for the selected source. Clauses can match all or any. Relative date rules include today, before today, this month, this year, and last seven days; you can also use explicit dates.

The editor previews values before Save. Table widgets have their own columns and sort. Bar and line widgets have category sort, palette, reference line, and running totals for additive values. Donuts show nonnegative additive shares. Change a widget's source to clear properties and filters that belonged to the previous source. Widget layouts and edited filters are saved by demo profile in the browser. Existing Notion databases are not imported or synchronized.

“Request file count” uses the declared request total where available. “Registered files” counts the distinct file records visible to the profile. To count files based on their own completion dates, choose the Files or Audio Output source rather than summing request counts by request creation date. Missing numeric values do not become zero. Quality reports are not a count of confirmed defects.

Test with `node --test tests/widget-studio-model.test.mjs` and a static build served to `node tests/widget-studio.browser.cjs <url>` (Playwright; optional CHROMIUM executable).
