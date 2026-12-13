All commands ran with CLAUDECODE and AI_AGENT unset, in core-bank after `pnpm install --frozen-lockfile`.
- `pnpm lint`: clean, no errors.
- `pnpm typecheck`: passed.
- `pnpm test`: 15 files and 160 tests passed. Before my fixes, 10 tests failed against the merged base, because the ledger array is frozen and getStore() returns a new snapshot each call.
- `pnpm build`: passed.
- `node tests/check-docs.mjs`: passed.
- `pnpm exec playwright test e2e/statements.spec.ts`: 3 of 3 passed in headless Chromium.
- Screenshots were captured from the standalone demo page with a temporary Playwright spec, which I removed afterwards.

1. Run the focused statement and mock-adapter tests with the repository’s pnpm test commands, including the February 2026 +12345, -2500 and +5 minor-unit fixture, expected EUR 123.50 credits, EUR 25.00 debits and EUR 98.50 net, and boundary and account-isolation cases.
passed: pnpm test: 15 files, 160 tests passed. They include the February 2026 +12345, -2500 and +5 fixture, with EUR 123.50 credits, 25.00 debits and 98.50 net. They also cover month-boundary rows and account isolation.

2. Run tests for empty months, account and month changes, CSV escaping and formula-like text, invalid or unsafe money, expired sessions and cross-customer requests; inspect the generated download contents.
passed: The same pnpm test run covers empty months, account and month changes, CSV escaping, formula neutralisation, unsafe money and totals, expired sessions, cross-customer access and session issuing after reset. The Playwright download test reads the generated CSV and checks the Simulation label, masked account, credits, debits and net rows.

3. Run applicable core-bank type-check, lint and build scripts using the documented local pnpm setup.
passed: pnpm lint is clean; the three check-docs.mjs no-undef errors are fixed by the node:process import. pnpm typecheck passed and pnpm build passed. node tests/check-docs.mjs passed with the same output as before.

4. When the frontend is runnable, exercise selection, download, empty and access-denied states in headless Chromium, check keyboard and mobile behavior, and capture desktop and mobile screenshots as review artifacts. Report any missing local integration or test tooling rather than claiming these checks passed.
passed: pnpm exec playwright test e2e/statements.spec.ts: 3 passed in headless Chromium. It covers keyboard focus order, account and month changes, the empty state with the download disabled, CSV download contents, a 390px mobile layout and denied, expired and reset sessions. Four screenshots saved in /state/artifacts. The page is standalone at /src/features/statements/demo.html and is not wired into App.tsx.

5. Review the diff for synthetic-only data, authorization on both selection and download, scope limited to core-bank/, and the two external task artifacts.
passed: git status shows only core-bank/ files changed: the statement feature, statement adapter and its test, and check-docs.mjs. All data is synthetic. Both listing and download re-authorize the session on every call. commit-message.txt and pull-request-title.txt are saved in /state/artifacts, outside the repo.

Frontend verification: captured
The standalone statements demo page was served by the Vite dev server and exercised in headless Chromium. The screenshots show the desktop totals, the empty state, the mobile layout and the access-denied state.