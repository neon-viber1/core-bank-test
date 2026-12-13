Ran with CLAUDECODE and AI_AGENT unset. pnpm typecheck and pnpm lint pass. Focused vitest on src/features/transfers and src/mocks: 9 files, 130 tests passed. Full pnpm test: 19 files, 219 tests passed, including the new regression test. git diff --check is clean and nothing is changed outside core-bank/.

1. Run the focused colocated transfer and mock-rail tests using the repository's configured pnpm test command; inspect assertions for sequential and concurrent success, failure, timeout, conflict, authorization, balance, posting, and reset cases.
passed: pnpm test: 219/219 passed. submit-transfer.test.ts (17 tests) covers sequential and concurrent success, failure and timeout, conflicts (including while in flight), authorization, balances, postings, reset, and the new settlement-error path.

2. Run the available core-bank/ type-check and relevant existing mock or transfer tests using the scripts defined in its package configuration.
passed: pnpm typecheck (tsc -b) and pnpm lint clean. Existing mock and transfer tests pass (130 in focused run).

3. Inspect the diff and run git diff --check to confirm changes are confined to core-bank/, contain no live integration or real customer data, and leave the app shell and shared package files untouched.
passed: git diff --check clean. git status shows only core-bank/ paths. No live integrations or real data.

Frontend verification: not_applicable
Changes are limited to transfer submission logic, a test and README text. No rendered UI changed.