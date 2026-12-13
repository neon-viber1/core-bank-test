Run with CLAUDECODE and AI_AGENT unset, after `pnpm install --frozen-lockfile`. `pnpm typecheck` passed. `pnpm lint` passed. `pnpm test` passed: 17 files, 188 tests. `pnpm build` passed. `node core-bank/tests/check-docs.mjs` passed. The headless Chromium payment-history keyboard test (`node src/features/payments/history.browser.test.mjs`) passed at desktop and mobile widths and wrote screenshots. I did not run the Playwright e2e suites (`pnpm test:e2e`, tests/e2e); the merge did not touch them. I did not run CI's workflow files directly.

1. Run the focused colocated tests using the repository's pnpm test commands. Verify scheduling just before, exactly at and after the due instant; immediate pending; posting, failure, reversal and cancellation; invalid transitions; repeated processing; and stable ordered timestamps after reset.
passed: `pnpm test` passed (17 files, 188 tests). That includes the payments lifecycle tests in src/mocks/payments/index.test.ts (before, at and after the due instant, immediate pending, post, fail, reverse, cancel, invalid transitions, repeat operations) and the clock reset test in src/mocks/repository/index.test.ts.

2. Run payment and ledger regression tests for {minor: 2500, currency: 'EUR'}: identical and conflicting idempotency retries, one debit, zero-sum postings, pending reservations, released reservations, compensating reversal, insufficient funds and atomic failure.
passed: The payments tests and repository ledger tests for {minor: 2500, currency: 'EUR'} passed: idempotent retry, conflicting key, one debit, balanced postings, pending reservation, release, compensating reversal, insufficient funds, atomic failure. Payments now use the shared ledger's reserve, post and reverse.

3. Run focused access tests for an authorized owner, another customer, an expired session and reset-cleared sessions; verify rejected reads and mutations leave history and balances unchanged.
passed: The owner-only payments test passed (another customer, expired session and reset-cleared session are rejected and leave history and balances unchanged). The authorization tests in src/auth/authorization.test.ts also passed.

4. Run the applicable pnpm typecheck, lint and build commands available in core-bank/.
passed: `pnpm typecheck`, `pnpm lint` and `pnpm build` all exit 0 (tsc 6.0.3, vite 8.4.2).

5. For a runnable frontend, exercise payment history and cancellation with keyboard navigation in headless Chromium at desktop and mobile widths, and capture screenshots of the status history and cancellation result as local artifacts. Use an existing feature test harness if the app shell does not expose the feature.
passed: `node src/features/payments/history.browser.test.mjs` passed in headless Chromium. It exercises keyboard cancellation at desktop and mobile widths. Screenshots were saved to /state/artifacts.

Frontend verification: captured
The payment-history view ran in headless Chromium through its feature test harness, since the app shell doesn't mount it. Keyboard cancellation was exercised at desktop and mobile widths, and the screenshots show the status history and the cancellation result.