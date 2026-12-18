# PM Command Center review

This is a separate branch based on the workspace/dashboard redesign. The original GitHub tracker and first design preview were not modified.

## 10-minute walkthrough

1. Open **Command center**. Choose **Open 1,000-request practice queue**, then compare **At Risk** and **Unknown Forecast**. The sample has exactly 20 action exceptions owned by the selected PM, including 8 at risk and 6 unknown; those are not additional counts to sum. Other sample requests can be ready for delivery.
2. In the queue, open **Handbook release 0001**. The blocked workflow is shown first; the independent Quick reference file appears when you choose **Show all files**. The drawer lets you step through the filtered exception list without leaving the queue. Finish the Formatting step in the sample to release its dependent QC step.
3. For reassignment, try **Include non-exception files**, then select tasks from **LAB-0002** and **LAB-0004** and preview for **Jordan**. The example yields one eligible task and three skips. Cancel the preview to leave them unchanged, or confirm to update only the eligible task. The bulk tool makes no changes to task status or delivery state.
4. Try saving a filtered view and returning to it. The command center, previous Overview, Requests, File setup, and Dashboards remain available side by side.

The practice queue is disposable: practice edits are discarded when you leave the fixture or reload. Its timestamps are invented, forecast snapshots stay fixed while you practice, and it never writes its requests into the demo's saved records. The regular sample continues to use the existing forecast engine. Personal view preferences stay on the browser and profile.

## Verification

- `node --test tests/pm-command.test.mjs tests/personal-dashboard.test.mjs`.
- Browser scripts `tests/pm-command.browser.cjs`, `tests/pm-path-comparison.browser.cjs`, and `tests/workspace-review.browser.cjs` take a served build URL. Supply Playwright and, if needed, set `CHROMIUM` to an executable.
- In a scripted comparison from each screen's landing state, opening the first high-priority blocker took one click from the command center versus two from the previous Overview → Request → task path. Three local browser runs per path are a smoke comparison, not a PM usability study or shared-backend performance test. Cross-request bulk reassignment had no equivalent on the previous Overview screen. The mixed test batch changed one intended assignment and skipped three; cancel changed none.
- Neither this UI branch nor its fixture tests real production concurrency or workloads. No shared login, database, or cross-device timer/prefs was added.
