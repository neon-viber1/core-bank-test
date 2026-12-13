pnpm install --frozen-lockfile, then pnpm typecheck (tsc -b) and pnpm lint (eslint) both pass clean. pnpm test (vitest run): 19 files, 218 tests passed, including submit-transfer.test.ts (16 tests) and the repository, payments, auth and accounts tests. git diff --check reported nothing. I removed the .pnpm-store directory that the install created at the repo root.

1. Run the focused colocated transfer and mock-rail tests using the repository's configured pnpm test command; inspect assertions for sequential and concurrent success, failure, timeout, conflict, authorization, balance, posting, and reset cases.
passed: pnpm test in core-bank: 218/218 passed. submit-transfer.test.ts 16/16 covers success/failure/timeout, sequential and concurrent retries, conflicts, authorization, balances and reset.

2. Run the available core-bank/ type-check and relevant existing mock or transfer tests using the scripts defined in its package configuration.
passed: pnpm typecheck (tsc -b) and pnpm lint exit clean. Existing repository, payments and auth tests pass.

3. Inspect the diff and run git diff --check to confirm changes are confined to core-bank/, contain no live integration or real customer data, and leave the app shell and shared package files untouched.
passed: git diff --check is clean. git status shows no paths outside core-bank/ after removing the stray .pnpm-store. No live integrations or real data.

Frontend verification: not_applicable
Merge resolution in mock repository and transfer submission logic. No rendered UI changed.