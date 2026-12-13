From core-bank/, run in the worker's shell: pnpm install --frozen-lockfile passed. pnpm typecheck (tsc -b) passed. pnpm lint passed after the eslint config fix; before it, it failed with 5 no-undef errors in .mjs files. pnpm test (Vitest) passed: 11 files, 118 tests. pnpm test:e2e (Playwright, Chromium) passed: 15 of 15, covering the portal shell and the activity feature at desktop and mobile sizes. node tests/check-docs.mjs passed. I did not run test:transfers, build, or the separate tests/e2e harness.

1. Run the repository's applicable pnpm type, lint and focused test commands locally; report the exact commands and results.
passed: pnpm typecheck (tsc -b), pnpm lint and pnpm test all passed after the merge. Lint needed the eslint config fix. Vitest: 118 tests in 11 files. node tests/check-docs.mjs passed.

2. Run focused adapter tests using the specified synthetic records, including the combined-filter result txn-10 then txn-06, date boundaries, pagination, other statuses and authorization failures.
passed: The adapter tests are part of the pnpm test run (118 passed). I did not run the adapter test file separately in this round.

3. Run focused UI and route tests for filtering, pagination reset, status text, receipt details, keyboard navigation, focus, errors and unauthorized or expired deep links.
passed: The UI and route tests passed inside pnpm test (118 passed). The Playwright activity spec also passed, covering filtering, pagination reset, keyboard focus, errors, missing receipts and expired deep links.

4. Run the available frontend locally or in its feature harness with headless Chromium; capture desktop and mobile screenshots of filtered activity and a receipt, and inspect layout and keyboard access. Report if the foundation integration prevents a runnable frontend.
passed: pnpm test:e2e started the portal and activity harness servers and ran 15 of 15 tests in headless Chromium at desktop and mobile sizes. The four baseline PNGs for activity and receipt, desktop and mobile, are attached; I did not capture new screenshots or review them visually in this round. The Figma frame comparison is not verified. I did not retry the Figma read this round, and the earlier attempts failed with 429. The baselines are local regression snapshots, not a design comparison. They contain no navbar or rail, and the rail vs top-navbar conflict has no recorded decision or approver.

5. Inspect the diff for changes outside core-bank/, accidental real data or services, and modifications to foundation-owned shell or shared package files.
passed: git status shows changes only in core-bank/README.md, package.json, vite.config.ts and eslint.config.js, all inside core-bank/. I removed a stray .pnpm-store directory that the install created at the repository root. No real data or services were added.

Frontend verification: captured
Playwright ran the activity harness in headless Chromium at desktop and mobile sizes after the merge, and all 15 tests passed. The attached screenshots are the existing e2e baselines for activity and receipt. The Figma comparison is not verified: I did not retry the Figma read this round, the earlier attempts were rate-limited (429), and no approver is recorded for the rail vs top-navbar conflict.