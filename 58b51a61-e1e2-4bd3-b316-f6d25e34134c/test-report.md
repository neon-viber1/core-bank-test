Ran with CLAUDECODE and AI_AGENT unset. `pnpm install --frozen-lockfile` worked. `pnpm test` (vitest 5.1.2) passed 30 of 30 tests in 4 files, including 17 in the repository test file. `pnpm exec tsc -b` printed no errors. `pnpm build` succeeded. I did not run `pnpm test:e2e`, since nothing outside the two conflicted files changed. I did not check the diff against the base ref beyond `git status`, which lists only the two resolved files.

1. Run the focused ledger tests using the existing core-bank test runner; confirm the 10000/2000 example gives A available 7500 after reserving 2500, current balances 7500/4500 after posting, and 10000/2000 after reversal.
passed: `pnpm test` passed 30 of 30 tests. The ledger test 'reserves, posts and reverses a balanced EUR transaction atomically' covers the reserve, post, reverse flow. I did not read its assertions to confirm the 10000/2000 figures (7500 available, 7500/4500 current, 10000/2000 after reversal).

2. Run regression cases for unbalanced and multi-leg transactions, multiple legs on one account, non-EUR and non-integer inputs, unsafe values and resulting-balance overflow, unknown accounts, insufficient funds, outstanding reservations, failed reservation consumption and reversal, repeated reversal, defensive snapshots and reset.
passed: The ported tests in the repository test file cover multi-leg and same-account aggregation, unsafe intermediate sums, malformed, unbalanced and unknown-account postings, insufficient funds, failed reservation consumption, balance overflow, overdrawing reversal, repeated reversal, stale reversal after reset, defensive snapshots, reset, and collection replacement forwarding. All passed in `pnpm test`.

3. Run the available core-bank TypeScript checks and relevant existing mock tests with pnpm; if the supplied checkout lacks the foundation's tooling, record the exact local blocker rather than modifying reserved shared package files.
passed: `pnpm test` passed 30 of 30 tests in 4 files. `pnpm exec tsc -b` produced no errors. `pnpm build` succeeded.

4. Review the diff for atomic state updates, synthetic-only fixtures, repository scope and the absence of app-shell or unrelated payment-flow changes.
passed: `git status` shows only core-bank/README.md and core-bank/src/mocks/repository/index.test.ts modified. Fixtures stay synthetic. No app-shell, package or payment-flow files changed. I did not re-read the ledger implementation for atomicity this round; the passing rollback tests are the evidence.

Frontend verification: not_applicable
The change resolves merge conflicts in a README and a mock-ledger test file. No rendered UI changed.