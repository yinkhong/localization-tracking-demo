# Batch manifest intake review

This is a synthetic, browser-local review build. Do not enter operational client data. There is no backend, file transfer, CRM write-back or multi-user concurrency guarantee. The CSV declares source availability; this prototype does not inspect the actual file or approved storage folder.

## Walkthrough

1. Select **Batch intake**. Download the supplied UTF-8 CSV template or choose **Load AM sample**. Choose an existing request, or create a hub-only request by entering a title. The first commit associates a batch reference with an immutable batch ID. Reuse the saved batch or its reference under the same request for retries.
2. Preview 2,000 AM rows; no changes are made until **Commit valid rows**. Preview the same CSV again and check that all are unchanged. Keys are text (e.g., `000000`), scoped to one batch. The same filename and key may exist in a different batch.
3. Load the PM sample. Expect 1,999 accepted and one awaiting source. Commit the batch, download the retry CSV, correct the missing row to `available`, and upload it against PM. Or load the built-in **Late source** sample. Confirm once to release one Preflight task, not 2,000.
4. Load **Changed revision**. It should show a conflict and cannot overwrite the accepted file, QC status, or a work log. Correct genuinely rejected rows in the exported retry CSV and resubmit only those rows. Omitting earlier accepted rows does not withdraw them. A held file or a changed artifact version needs a separate reviewed resolution; retries do not silently remove the hold or replace the source.
5. Open the linked request. Large requests show 50 accepted files per page with a batch selector. A missing or held manifest slot doesn't become a work item and prevents automatic workflow finalization. Batch totals count held/awaiting slots; the file grid shows accepted files.

## CSV format and limits

UTF-8, comma-separated, with `file_key,filename,revision,source_status,pages`. Pages are optional. Source status is `available`, `missing`, or `hold`. Keys are case-sensitive within a batch; preserve leading zeros as text when editing in Excel. Use filenames, not folder paths. One CSV supports up to 10,000 data rows and 4 MB; browser storage can impose a separate total capacity limit. The batch reference is request-scoped and case-insensitive. Keep the same reference when importing a continuation. Invalid rows and in-file duplicate keys are not created. Preview and cumulative totals are separate.

## Verification and limits

- `node --test tests/manifest-intake.test.mjs`.
- Build and serve `dist`; then `node tests/manifest-intake.browser.cjs <url>` with Playwright installed (optional `CHROMIUM` executable).
- Verified two synthetic 2,000-row batches, unchanged replay, late arrival, held and conflict rules, stale preview, separate retry export, and browser persistence. This does not establish shared database durability, production throughput, or readiness to replace a real workbook.
- The next production pilot should use a sanitized representative workbook, verify its durable file key and source-availability authority, and test concurrent commits with database uniqueness and transactions before retiring the workbook.
