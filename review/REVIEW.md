# Project Time Tracker: workspace and dashboard review

This is a review branch based on main at c86c3ab, not a migration of production data. The public demo and its browser data key are unchanged. This variant uses examples and a separate browser storage namespace.

## Walkthrough

1. Go to **Requests → Member handbook refresh**. Compare **Table**, **Board** and **Timeline**. In Table, group by assignee and hide a column. The view settings save for that demo profile and request.
2. Open **QC** to see the task drawer and its Formatting prerequisite. On **My work**, the default sample profile Alex can finish the first Formatting task and see QC move from Blocked to Ready. The existing file-level workflow rules are reused. **File setup** retains the previous workflow editor and bulk controls.
3. Open **Dashboards → Team Capacity → Add widget**. Set the metric to **Logged work time**, group by **Account**, and choose **Formatting** as the card task type. Review the underlying sessions by clicking the total or a bar. Use Customize to reorder, resize, or remove cards. Private settings are saved independently for each demo profile in the current browser.

The Timeline distinguishes actual scheduled time from a due-date marker. It is not an alternate forecast engine. Dashboard time calculations use closed dated sessions and exclude running time, breaks and legacy totals without a logged session. Team attribution follows the demo's current task/team mapping, not an immutable historical roster.

## Verification and scope

- `npm ci` then `npm run build` creates the static review build.
- `node --test tests/personal-dashboard.test.mjs` verifies aggregation and Date worked boundaries.
- Serve `dist` over localhost; run `node tests/workspace-review.browser.cjs <url>` with Playwright available. Set `CHROMIUM` to use an installed browser.
- Browser/demo state only. There is no new production sign-in, shared API, server-side timer lock, cross-device profile sync, or long-term data infrastructure in this branch. Those belong in the shared rollout. Do not upload live work data to the demo.
