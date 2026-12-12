With CLAUDECODE and AI_AGENT unset: pnpm typecheck passed and pnpm lint passed with zero warnings. pnpm test passed 11 of 11. pnpm build followed by pnpm e2e passed 8 of 8 in headless Chromium, including the new receipt-error test. That test checks the "Receipt unavailable" heading is focused, the alert is shown, the activity pagination is absent, and retry shows the receipt for txn-12 with heading focus. The first version of the new test failed because the fixture read its query flag after the route replaced the URL. I fixed the fixture and the test then passed. The screenshot test was rerun with SCREENSHOT_DIR=/state/artifacts and regenerated the four screenshots. The Figma read was retried and returned 429.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck, pnpm lint (max-warnings=0), pnpm test (11 of 11) and pnpm build all passed after this round's change.

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: pnpm test passed 11 of 11. The adapter tests cover txn-01 to txn-12, the combined filter returning txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures. The adapter code is unchanged.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: pnpm e2e passed 8 of 8. The tests cover filtering, pagination reset, status text, receipt details, keyboard focus, retry, missing receipts, expired-session deep links, invalid-range clearing, malformed-URL handling and the new receipt-error state with retry.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: The harness ran in headless Chromium. The screenshot test was rerun with SCREENSHOT_DIR=/state/artifacts and regenerated the desktop and mobile screenshots of filtered activity and a receipt. Keyboard access is covered by e2e. The Figma comparison was retried and returned 429 ("Retry after 307718 seconds"). It is recorded as not verified in the PR description, as the work item's human clarification directs.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: Only core-bank/ files are changed. This round touched core-bank/src/features/activity/app.ts, core-bank/e2e/activity.spec.ts and core-bank/e2e/fixtures/activity.ts. Data is synthetic. No foundation shell or shared package files were changed.

Frontend verification: captured
The harness ran in headless Chromium and the desktop and mobile screenshots of filtered activity and a receipt were regenerated this round, with keyboard and focus e2e checks passing, including the new receipt-error state. The Figma frame comparison is not verified because the connector returned 429 on every retry. The work item's human clarification directs recording it as not verified in the PR description, and it is recorded there.