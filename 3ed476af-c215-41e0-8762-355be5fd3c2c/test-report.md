Ran with CLAUDECODE and AI_AGENT unset, after pnpm install --frozen-lockfile. pnpm typecheck: passed after the test fix (it failed first on the two push calls). pnpm lint: passed. pnpm test: 14 files, 155 tests passed. pnpm test:e2e: 15 passed in Chromium, covering the portal shell and activity at desktop and mobile sizes. node tests/check-docs.mjs: passed. pnpm exec playwright install chromium failed with an EACCES error, but a Chromium browser was already available and the e2e run used it. The activity screenshots are the local regression baselines, not a Figma comparison.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck, pnpm lint and pnpm test all pass: 155 tests in 14 files, 0 failures. Typecheck initially failed on readonly ledgerEntries.push in activity.test.ts, fixed by reassignment.

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: src/mocks/activity.test.ts passes within pnpm test. It covers the combined filter returning txn-10 then txn-06, inclusive date bounds, pagination, scheduled and cancelled records, and access and expiry denial.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: pnpm test:e2e: 15 of 15 passed in Chromium, including activity filters, status labels, retry, date validation, keyboard focus, missing receipts and expired-session deep links. The UI tests inside pnpm test also passed.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: The activity harness ran in headless Chromium through the e2e suite at desktop and mobile sizes. Screenshots of filtered activity and the receipt are saved in /state/artifacts. The Figma frame comparison remains unverified, as the human clarification allows.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: git status shows only core-bank/README.md, core-bank/vite.config.ts and core-bank/src/mocks/activity.test.ts changed in this round. No paths outside core-bank/ changed (the stray .pnpm-store at the repository root was removed), and no real data or services were added.

Frontend verification: captured
The activity harness ran in headless Chromium through the e2e suite. Desktop and mobile screenshots of filtered activity and a receipt are saved in /state/artifacts. They are local regression baselines. The Figma frame comparison is not verified because Figma reads were rate-limited and no Figma resource was available via MCP; this round did not retry it.