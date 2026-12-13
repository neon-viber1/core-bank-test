Run with CLAUDECODE and AI_AGENT unset on Node v22.24.0. At the base, `pnpm test` passed 24 files / 238 tests. The new file passed 24/24, twice in a row. After the change, `pnpm test` passed 25 files / 262 tests, `pnpm typecheck` (tsc -b) passed, and `pnpm lint` (eslint .) passed with no output. No .github or CI configuration exists in the repo. Playwright and browser suites were not run because the change is test-only.

1. At the base revision, run the existing core-bank test command and exercise the available public entry points: what do callers actually receive for expiry, overdraft, duplicate submission, timeout, cancellation, and unauthorized access? Record existing coverage and any unavailable scenario without assuming a failure.
passed: At the base, `pnpm test` passed 24 files / 238 tests. Existing tests already exercise these entry points, so I recorded coverage without assuming failures. Callers receive: AuthError challenge_expired and session_unavailable for expiry; TransferSubmissionError unauthorized or insufficient_funds; PaymentError insufficient_funds and idempotency_conflict; reused transfer results for duplicates; a pending transfer with a reservation on timeout; PaymentError invalid_transition for bad cancellation; not_found, invalid_payment or AuditAccessError for unauthorized access. What was missing was one cross-module regression set covering all the scenarios.

2. Run the new focused tests locally with the repository’s configured test runner, including controlled expiry, EUR 2500 duplicate and conflict cases, timeout and retry, cancellation, and two-customer and operations isolation.
passed: `pnpm exec vitest run src/mocks/regression` passed 24/24. It covers controlled expiry of codes and sessions, EUR 2500 duplicate and conflict cases, rail timeout and failure with retry, cancellation, and two-customer and operations isolation.

3. Run the existing core-bank test suite and any configured local type-check and lint scripts; report failures or unavailable tooling.
passed: `pnpm test` passed 25 files / 262 tests. `pnpm typecheck` (tsc -b) and `pnpm lint` (eslint .) both passed with no errors on Node v22.24.0. No CI configuration exists in the repository.

4. Repeat the focused tests to check deterministic results and confirm they use reset state, simulated time and mock rail responses.
passed: The focused file was run twice more with identical 24/24 results. Each test builds a fresh createRepository() after resetStore(), advances the simulated clock explicitly through advanceTime or injected now functions, and uses createMockTransferRail with a fixed outcome. No real time, randomness or network is involved.

Frontend verification: not_applicable
The change adds test files only (core-bank/src/mocks/regression/failure-retry-isolation.test.ts). No rendered UI or source behavior changed.