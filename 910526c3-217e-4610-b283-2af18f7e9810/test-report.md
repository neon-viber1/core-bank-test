With CLAUDECODE and AI_AGENT unset: pnpm install --frozen-lockfile, pnpm typecheck and pnpm lint were clean. pnpm test passed (18 files, 197 tests). pnpm test:e2e passed (24 tests, Chromium, desktop and mobile). The first typecheck failed only because node_modules was missing; it passed after install.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck, pnpm lint and pnpm test exited 0 after the merge (197 tests passed).

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: The adapter tests in the full pnpm test run passed. They cover the combined filter, date boundaries, pagination, other statuses and authorization failures.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: The UI and route tests in pnpm test and the activity Playwright specs passed: filtering, paging, status text, receipt, keyboard focus, error states and expired-session deep links.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: pnpm test:e2e passed all 24 tests in headless Chromium against the built activity harness. The desktop and mobile activity and receipt screenshots are attached.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: The merge-resolution diff touches only core-bank/README.md and core-bank/vite.config.ts. The untracked ../.pnpm-store/ directory is an install cache that is not part of the change. No real data or services were added.

Frontend verification: captured
The activity harness ran in headless Chromium through the e2e suite, which passed after the merge. Desktop and mobile screenshots of the activity list and the receipt are attached.