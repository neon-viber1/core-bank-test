The core-bank/ checks ran with CLAUDECODE and AI_AGENT unset, after `pnpm install`. `pnpm test` (vitest) passed 5 files and 33 tests. `pnpm typecheck` (tsc --noEmit) exited clean. `git diff --check` was clean. Before the node:test-to-vitest change, `pnpm test` failed because vitest cannot bundle node:test.

1. Run the focused colocated transfer and mock-rail tests using the repository's configured pnpm test command; inspect assertions for sequential and concurrent success, failure, timeout, conflict, authorization, balance, posting, and reset cases.
passed: `pnpm test` in core-bank/ passed 33 of 33 tests in 5 files, including submit-transfer.test.ts. It covers sequential and concurrent success, failure and timeout, conflicts (including one while the original is in flight), authorization, balances, postings and reset. The concurrent test now asserts that each caller gets a distinct result wrapper that shares the same transfer snapshot.

2. Run the available core-bank/ type-check and relevant existing mock or transfer tests using the scripts defined in its package configuration.
passed: `pnpm typecheck` (tsc --noEmit) produced no errors. The full vitest suite, including the existing repository tests, passed.

3. Inspect the diff and run git diff --check to confirm changes are confined to core-bank/, contain no live integration or real customer data, and leave the app shell and shared package files untouched.
passed: `git diff --check` was clean. The changed files are core-bank/README.md, core-bank/src/features/transfers/submit-transfer.ts and core-bank/src/features/transfers/submit-transfer.test.ts. No app shell or package files were changed, and the tests use only synthetic data.

Frontend verification: not_applicable
The change is backend mock logic, tests and documentation, with no rendered UI.