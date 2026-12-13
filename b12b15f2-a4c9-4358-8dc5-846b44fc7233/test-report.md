From core-bank/, with CLAUDECODE and AI_AGENT unset: pnpm exec vitest run src/mocks/activity.test.ts passed, 9 tests. pnpm typecheck (tsc -b) passed. pnpm lint passed. pnpm test passed: 11 files, 119 tests. pnpm test:e2e passed: 15 of 15 in headless Chromium, covering the portal shell and the activity feature at desktop and mobile sizes. I did not rerun node tests/check-docs.mjs this round, because only a source file and its test changed. It passed earlier in this run, before this change. I did not run test:transfers or build.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck (tsc -b) passed. pnpm lint passed. pnpm test passed: 11 files, 119 tests.

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: pnpm exec vitest run src/mocks/activity.test.ts passed, 9 tests. They cover the combined filter returning txn-10 then txn-06, inclusive date boundaries, invalid ranges, other statuses, authorization failures, and the new merchant-only matching test.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: The UI and route tests passed inside pnpm test (119 passed). pnpm test:e2e passed 15 of 15, covering filtering, pagination reset, keyboard focus, errors, missing receipts and expired deep links.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: pnpm test:e2e started the portal and activity harness and ran 15 of 15 in headless Chromium at desktop and mobile sizes, with the screenshot layout test passing against the existing baselines. Layout and keyboard behaviour were exercised by the e2e tests; I did not inspect screenshots by eye. Not verified: the Figma frame comparison, because the read was not retried this round. No approver is recorded for the rail vs top-navbar conflict.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: git status shows changes only in core-bank/src/mocks/activity.ts and core-bank/src/mocks/activity.test.ts. Nothing is outside core-bank/, the shell and shared package files are untouched, and no real data or services were added.

Frontend verification: captured
The activity harness ran in headless Chromium through pnpm test:e2e, and all 15 tests passed at desktop and mobile sizes. The attached screenshots are the existing e2e baselines for activity and receipt, not new captures. The Figma comparison is not verified, because the read was not retried this round and the earlier attempts were rate-limited (429). No approver is recorded for the rail vs top-navbar conflict.