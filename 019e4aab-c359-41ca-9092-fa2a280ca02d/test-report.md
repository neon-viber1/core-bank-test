With CLAUDECODE and AI_AGENT unset: pnpm install, pnpm typecheck (tsc -b) and pnpm lint (eslint .) were clean. pnpm test passed 26 files and 271 tests, including the activity adapter and UI tests. pnpm test:e2e passed all 24 Chromium tests (portal, auth, authorization, beneficiaries and activity), covering filters, pagination reset, status labels, receipt, keyboard focus, missing receipts and expired sessions. The Figma comparison was not re-run: the live read was rate-limited earlier and this round re-checked nothing against it.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck and pnpm lint exited clean. pnpm test: 26 files, 271 tests passed.

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: The adapter tests ran inside pnpm test (271 passed). They cover the combined filter, date boundaries, pagination, other statuses and authorization failures.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: The UI tests ran inside pnpm test. pnpm test:e2e: 24 passed, including activity filters, pagination reset, status text, receipt, keyboard focus, error states and expired-session deep links.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: pnpm test:e2e ran in headless Chromium. It built and served the activity harness on port 4174 and captured desktop and mobile screenshots of the activity list and the receipt.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: git diff shows changes only under core-bank/, in eslint.config.js, package.json, playwright.config.ts, vite.config.ts and README.md. There is no real data or service, and no foundation shell or shared package changes in the merge resolution.

Frontend verification: captured
The activity harness ran in headless Chromium through the Playwright suite, which saved desktop and mobile screenshots of the activity list and the receipt. Those show the top navbar, row layout, status chip and primary button. Frame comparison was by hand against the supplied images, as the README states; the live Figma read was not retried this round.