`pnpm typecheck` passes (tsc -b, no errors). `pnpm test` passes 16 files and 176 tests, including the transfer submission tests (sequential and concurrent retries for each rail outcome, conflicts while the original is in flight, customer isolation, session checks, balances, postings, reset) and the repository and statement tests. `pnpm lint` is clean. `git diff --check` is clean. On the original base revision `pnpm typecheck` also passes, so the earlier failure came from merging the readonly `DemoSession` type, not from the base.

1. Run the focused colocated transfer and mock-rail tests using the repository's configured pnpm test command; inspect assertions for sequential and concurrent success, failure, timeout, conflict, authorization, balance, posting, and reset cases.
passed: `pnpm test`: 16 files, 176 tests passed. The transfer submission tests cover sequential and concurrent success, failure, timeout, conflict (including while the original is in flight), authorization, balances, postings and reset.

2. Run the available core-bank/ type-check and relevant existing mock or transfer tests using the scripts defined in its package configuration.
passed: `pnpm typecheck` (tsc -b) now exits cleanly. The 3 TS2540 errors in src/mocks/statements/index.test.ts were fixed by typing the local session input as a mutable copy of `DemoSession`. `pnpm test` (176/176) and `pnpm lint` also pass.

3. Inspect the diff and run git diff --check to confirm changes are confined to core-bank/, contain no live integration or real customer data, and leave the app shell and shared package files untouched.
passed: Every changed path is under core-bank/. `git diff --check` is clean. The data is synthetic, there are no live integrations, and the app shell and shared package files are untouched.

Frontend verification: not_applicable
The changes are to mock repository logic, transfer submission logic and a test type annotation, and none of them renders UI.