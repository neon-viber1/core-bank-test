All commands ran with CLAUDECODE and AI_AGENT unset, on Node 22.24.0 and tsc 5.9.3.

- The README Node test suite (repository, payments service and history view) passed, 31 of 31.
- The README strict typecheck on the source files exited 0.
- A separate typecheck of `history.test.ts` with DOM types showed no TS2300; the only remaining errors were missing `node:` module types.
- The Chromium keyboard test passed at desktop 1440×1000 and mobile 390×844, and screenshots were regenerated.
- `git diff --check` was clean.
- There is no package manifest, lint config or CI workflow in `core-bank/`, so there was no `pnpm` command, lint or build to run.

1. Run the focused colocated tests using the repository's pnpm test commands. Verify scheduling just before, exactly at and after the due instant; immediate pending; posting, failure, reversal and cancellation; invalid transitions; repeated processing; and stable ordered timestamps after reset.
passed: `node --experimental-strip-types --test` on the repository, payments and history test files: 31 pass, 0 fail. This covers due-time boundaries, immediate pending, post, fail, reverse and cancel, invalid and repeated operations, and reset ordering. There is no package.json, so this README command is used instead of pnpm test.

2. Run payment and ledger regression tests for {minor: 2500, currency: 'EUR'}: identical and conflicting idempotency retries, one debit, zero-sum postings, pending reservations, released reservations, compensating reversal, insufficient funds and atomic failure.
passed: The same 31-test run includes the €25.00 {minor:2500,currency:'EUR'} cases: identical and conflicting idempotency retries, a single debit, zero-sum postings, reservations and releases, compensating reversal, insufficient funds and atomic failure.

3. Run focused access tests for an authorized owner, another customer, an expired session and reset-cleared sessions; verify rejected reads and mutations leave history and balances unchanged.
passed: The same run includes tests for the authorized owner, another customer, an expired session and reset-cleared sessions. Rejected reads and mutations leave history and balances unchanged.

4. Run the applicable pnpm typecheck, lint and build commands available in core-bank/.
passed: The README `tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions` command on the repository, payments and history sources exited 0. Typechecking `history.test.ts` with DOM types showed no TS2300; only the missing `node:` module types were reported. There is no pnpm lint or build script and no lint config in core-bank/.

5. For a runnable frontend, exercise payment history and cancellation with keyboard navigation in headless Chromium at desktop and mobile widths, and capture screenshots of the status history and cancellation result as local artifacts. Use an existing feature test harness if the app shell does not expose the feature.
passed: `node --test src/features/payments/history.browser.test.mjs` passed in headless Chromium at desktop 1440×1000 and mobile 390×844, including keyboard cancellation. Screenshots were regenerated in /state/artifacts/core-bank-13/.

Frontend verification: captured
Ran the real history view in headless Chromium at 1440×1000 and 390×844 and exercised keyboard cancellation. The screenshots show status text, ordered timestamped history and the cancelled result.