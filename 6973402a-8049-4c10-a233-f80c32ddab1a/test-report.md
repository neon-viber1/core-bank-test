Ran with CLAUDECODE and AI_AGENT unset. pnpm test:e2e: 23 passed in Chromium (portal, auth, authorization, beneficiaries and activity specs). pnpm lint: passed. pnpm typecheck: passed. The earlier pnpm test run of 155 unit tests is unchanged, since this round touched only the Playwright config.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck and pnpm lint passed this round. pnpm test passed earlier (155 tests in 14 files) and nothing it covers has changed.

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: src/mocks/activity.test.ts passes within pnpm test. It covers txn-10 then txn-06 for the combined filter, inclusive date bounds, pagination, other statuses and authorization failures.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: pnpm test:e2e: 23 of 23 passed in Chromium, including the activity spec's filtering, status text, retry, keyboard focus, missing receipts and expired-session deep links.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: The activity harness ran in headless Chromium at desktop and mobile sizes. Four screenshots are in /state/artifacts. The Figma comparison is not verified because of the 429 rate limit, as the human clarification allows.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: This round changed only core-bank/playwright.config.ts. Nothing outside core-bank/ changed, and no real data or services were added.

Frontend verification: captured
The activity harness ran in headless Chromium through the e2e suite, with desktop and mobile screenshots of filtered activity and a receipt. These are local regression baselines. The Figma frame comparison is not verified because the Figma API returned a 429 rate limit on retry.