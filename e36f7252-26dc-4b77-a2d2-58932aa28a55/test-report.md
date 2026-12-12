With CLAUDECODE and AI_AGENT unset: pnpm typecheck passed and pnpm lint passed with zero warnings. pnpm e2e passed 7 of 7 using the default per-test output path. I then ran the screenshot test with SCREENSHOT_DIR=/state/artifacts, which passed and regenerated the four screenshots. I did not rerun pnpm test this round because the only change is in the e2e spec; the last run passed 11 of 11. The Figma read was retried and returned 429.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck and pnpm lint (max-warnings=0) passed after this round's change. pnpm test passed 11 of 11 in the last run and is unaffected by an e2e-only change.

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: The adapter tests in pnpm test passed 11 of 11 in the last run. They cover txn-01 to txn-12, the combined filter returning txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures. The adapter code is unchanged.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: pnpm e2e passed 7 of 7 this round. The tests cover filtering, pagination reset, status text, receipt details, keyboard focus, retry, missing receipts, expired-session deep links, invalid-range clearing and malformed-URL handling.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: The harness ran in headless Chromium. The screenshot test was rerun with SCREENSHOT_DIR=/state/artifacts and regenerated the desktop and mobile screenshots of filtered activity and a receipt. Keyboard access is covered by e2e. The Figma comparison was retried and returned 429 ("Retry after 308636 seconds"). It is recorded as not verified in the PR description, as the human clarification directs.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: Only core-bank/ files are changed. This round touched only core-bank/e2e/activity.spec.ts. Data is synthetic and no foundation shell or shared package files were changed.

Frontend verification: captured
The harness ran in headless Chromium and the desktop and mobile screenshots of filtered activity and a receipt were regenerated this round, with keyboard e2e checks passing. The Figma frame comparison is not verified because the connector returned 429 on every retry. The human clarification directs recording it as not verified in the PR description.