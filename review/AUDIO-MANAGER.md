# Audio Manager dashboard

Open **Dashboards → Audio Manager**. In the demo, choose **Load sample data** for a fictional set of completed files, stage work, and quality reports. The samples do not become tracker records. Choose **Use tracker records** to return to the existing browser workspace. No external dashboard or account data is imported.

- **KPI cards** separate completed files, completed stages, human work time, current workload, dated on-time file completions, and quality reports. A file counts once only after all noncancelled Audio leaf stages are complete and dated. Compare delivery against the explicit file commitment when available; otherwise use the request's committed due date. Missing dates do not become failures or successes.
- **Trend** switches between completed files and logged time. Account, operator, stage and date filters apply together. Date filters use completion dates, local dates worked, and quality report-opened dates, respectively. The open queue is a current snapshot and does not disappear when a historical range is selected.
- **Stage workload** shows Preprocessing, Tracklisting, Generation, Listening QC, and Packaging when present. Select an Audio stage on a leaf task or subtask in the task drawer/page as needed. Working time is attributed to the person who logged it; completed files to the final completion actor, not the current assignee.
- **Operator and account widgets**, **Action queue**, **Quality reports**, and **Completed files** support inspection of the results. Account totals can be exported as CSV. A linked quality report is not necessarily a confirmed defect, and a completed Audio file is not proof of client delivery.
- Personal widget visibility, order, widths, and filters save per profile and browser. Data is still browser-local in the demo, not production telemetry.

Verification: `node --test tests/audio-manager-model.test.mjs`, `npm run build`, and `node tests/audio-manager.browser.cjs <url>` in a local browser with Playwright. Set `CHROMIUM` if needed.
