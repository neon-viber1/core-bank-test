Run with CLAUDECODE and AI_AGENT unset. pnpm typecheck passed. pnpm lint passed. pnpm test: 155 passed. pnpm test:e2e: 24 passed in Chromium (activity project 13, including the new frame-trait test; the rest are the portal, auth, authorization and beneficiaries specs). node tests/check-docs.mjs passed. I viewed the regenerated desktop and mobile screenshots of filtered activity and the receipt and checked them against the three frames.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck, pnpm lint and pnpm test all passed (155 tests). pnpm test:e2e: 24 of 24 passed. node tests/check-docs.mjs passed.

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: src/mocks/activity.test.ts is part of pnpm test (155 passed). It covers txn-10 then txn-06 for the combined filter, inclusive dates, pagination, other statuses and authorization failures. The adapter was not changed this round.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: The activity Playwright project passes 13 of 13 on the restyled pages. It covers filtering, pagination reset, status text, receipt details, keyboard focus, receipt-heading focus, retry errors, and missing or expired-session deep links. The new test checks the navbar, row order, chip colour and primary button.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: The harness ran in headless Chromium at 1440 and 390 px widths. Desktop and mobile screenshots of filtered activity and a receipt are in /state/artifacts and were compared by eye with frames 02, 04 and 05. Layout shows no horizontal overflow, and keyboard focus checks pass.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: git status shows changes only under core-bank/: README.md, e2e spec and fixture, four snapshots, and the activity app.ts, index.html and styles.css. App.tsx, src/styles.css and shared files are untouched, and there is no real data or service.

Frontend verification: captured
The activity harness ran in headless Chromium. Desktop and mobile screenshots of filtered activity and a receipt show the shell's top navbar and the list and receipt styling compared by hand with the attached frames 02, 04 and 05. The remaining deviations are listed in the summary.