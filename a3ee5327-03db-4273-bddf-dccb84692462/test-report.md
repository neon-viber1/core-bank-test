With CLAUDECODE and AI_AGENT unset, in core-bank/: `pnpm install --frozen-lockfile` succeeded. The first `pnpm typecheck` failed with a read-only property error in transfer.test.ts. After the cast, `pnpm typecheck` and `pnpm lint` both pass. `pnpm test` (before the cast, which changes only a type) passed 14 files and 149 tests. After the cast, `pnpm vitest run src/features/transfers/transfer.test.ts` passed 15 tests. `node core-bank/tests/check-docs.mjs` passed. `git diff --check` is clean. I did not run the browser tests (`pnpm test:e2e`, `pnpm test:transfer-page`).

1. Run the focused colocated transfer and mock-rail tests using the repository's configured pnpm test command; inspect assertions for sequential and concurrent success, failure, timeout, conflict, authorization, balance, posting, and reset cases.
passed: `pnpm test` passed 14 files and 149 tests, including the transfer and repository tests. After the type-only test edit, `pnpm vitest run src/features/transfers/transfer.test.ts` passed 15 tests.

2. Run the available core-bank/ type-check and relevant existing mock or transfer tests using the scripts defined in its package configuration.
passed: `pnpm typecheck` (tsc -b) and `pnpm lint` pass. Typecheck failed on a read-only assignment in transfer.test.ts until the cast was added.

3. Inspect the diff and run git diff --check to confirm changes are confined to core-bank/, contain no live integration or real customer data, and leave the app shell and shared package files untouched.
passed: `git diff --check` is clean. The only modified files are core-bank/README.md and core-bank/src/features/transfers/transfer.test.ts. No app shell or package files changed, and the data is synthetic.

Frontend verification: not_applicable
This round only merged documentation and fixed a type in a test. Nothing in the UI changed.