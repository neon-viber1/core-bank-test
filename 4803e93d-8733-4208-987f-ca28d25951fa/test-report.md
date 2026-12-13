With CLAUDECODE and AI_AGENT unset: `pnpm install` succeeded, `tsc --noEmit` was clean, `vitest run` passed 146 of 146 tests, `pnpm lint` was clean, and `node tests/check-docs.mjs` passed (6 sections, 67 content requirements, 2 local links).

1. Run the focused ledger tests using the existing core-bank test runner; confirm the 10000/2000 example gives A available 7500 after reserving 2500, current balances 7500/4500 after posting, and 10000/2000 after reversal.
passed: Full vitest run passed 146 of 146 tests after the merge. That run includes the repository and ledger tests; I did not run the 10000/2000 example separately or check it by name.

2. Run regression cases for unbalanced and multi-leg transactions, multiple legs on one account, non-EUR and non-integer inputs, unsafe values and resulting-balance overflow, unknown accounts, insufficient funds, outstanding reservations, failed reservation consumption and reversal, repeated reversal, defensive snapshots and reset.
passed: The same vitest run passed, including the ledger regression tests. I did not enumerate individual cases this round.

3. Run the available core-bank TypeScript checks and relevant existing mock tests with pnpm; if the supplied checkout lacks the foundation's tooling, record the exact local blocker rather than modifying reserved shared package files.
passed: `pnpm exec tsc --noEmit` and `pnpm lint` were clean, vitest passed, and the docs check passed.

4. Review the diff for atomic state updates, synthetic-only fixtures, repository scope and the absence of app-shell or unrelated payment-flow changes.
passed: This round's changes are limited to the two conflicted files under core-bank/, and the README keeps both sides' content. No app shell or payment-flow changes were made. The pnpm store directory created at the repo root was removed.

Frontend verification: not_applicable
The changes are documentation and a documentation check script; nothing was rendered.