# Production Workspace design review

Compared against the deployed tracker before the change (GitHub Pages build
`62eaa9e`). The downloaded homepage matched that revision byte-for-byte; a
local browser replay of that file was used for the design audit.

## What each reference contributed

| Reference | What it is best at | How it informed this pass |
| --- | --- | --- |
| [Extract Design System (arvindrk)](https://github.com/arvindrk/extract-design-system/tree/main/skills/extract-design-system) | Inventory the primitives a site actually uses before standardizing them. | Measured the existing homepage: green `#205d52` primary controls, muted side rail, white flat panels, system font fallback, compact table padding. Kept that identity, gave shared spacing, focus, surfaces and nav dimensions names in `src/workspace-design.css`, and avoided cloning another product's styling. |
| [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | Choose a visual hierarchy and interaction pattern that fit the product. | Optimized for dispatch rather than a decorative analytics landing page: four actionable, scoped queue cards, a compact risk panel, clear units and a distinct empty state. Kept admin and configuration features secondary. |
| [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines) | Audit the mechanics: links, target sizes, focus, keyboard, navigation state and status messaging. | Real links for the rail and queue cards, URL-restorable queue views, a skip link, mobile menu targets, a native modal for app-level forms, and tabular numbers. |
| [Emil Kowalski's Design Engineering](https://github.com/emilkowalski/skills/blob/main/skills/emil-design-eng/SKILL.md) | Choose when motion or feedback helps, then keep the effect quiet and quick. | Desktop hover reveals labels without moving the workspace; click alone pins and changes its width. Small controls give brief press feedback and disable motion for reduced-motion users. No entrance animation for frequently visited dashboard content. |

## Design rules for follow-up work

- **PM first:** A count belongs to exactly one work unit. Requests, file-level task operations and defect reports are separate; open reports are not confirmed defects. Every queue snapshot link should land on the matching view, including when its count is zero. Do not imply that the prototype's dates, forecasts or capacity are live.
- **Dense but readable:** Default to the system font stack and short, sentence-case labels. Use the 4/8/12/16/24/32px workspace spacing scale. Use tables with explicit units when comparing rows. Keep numeric columns aligned and afford local horizontal scrolling for wide tables.
- **Color:** Use muted green for navigational intent and distinct labeled state colors. Charts retain D3 Category10; the sample trend uses its first color for one series across all four points. Do not recolor or relabel series on filters. Keep state information in text, not just hue.
- **Navigation:** The desktop rail is pinnable and remembers the current browser's choice. In compact mode, a pointer hover reveals labels above the content and does not reflow it. On phones, use the native modal menu. Preserve a sensible focus order and a clear text name for every icon-only item. The record routes accept ordinary links within this browser-local demo; a shared URL does not make underlying records shared.
- **Motion:** Use motion only for feedback or spatial orientation. The high-frequency controls use a short transform, and reduced-motion settings disable it. Do not animate dashboard contents or table rearrangements in this pass.
- **Scope:** The main tracker shell, dashboard and queue routes changed. Widget Studio, Manifest Intake and Audio Metrics remain independently built; links were added, but their bundles, dashboard permissions, timer/store model and scheduling/forecast rules were not changed.

## Verify and build

- `node --test tools/test-workspace.mjs` checks URL parsing, role gating and queue classification.
- `npm run build && node tools/build-pages.mjs` rebuilds only the standalone `docs/index.html`. It intentionally leaves the three sibling demos and their assets in place.
- `python tools/test-workspace-browser.py <demo-root-url>` uses Python Playwright with a local Chromium. Set `CHROMIUM` if using an existing browser binary. Tests use synthetic data and temporary browser contexts. `tools/audit-live.py` can capture a fresh computed-style baseline.
