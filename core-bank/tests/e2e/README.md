# Synthetic banking E2E walkthrough

This folder contains a **test-only** banking demo and Playwright walkthrough. The worktree has no application or feature modules to integrate with, so the UI and in-memory mock API here stand in for the missing application interfaces. It does not verify production integration. It makes no external banking, identity, or payment-rail calls; all customer, account, payee, session, ledger, and payment data is synthetic.

## Run locally

From `core-bank/`:

```sh
pnpm --dir tests/e2e install
pnpm --dir tests/e2e exec playwright install chromium
pnpm --dir tests/e2e build
pnpm --dir tests/e2e test
```

The browser suite starts the local mock server and runs in desktop and mobile Chromium projects. To run just the main walkthrough, use `pnpm --dir tests/e2e test:ui`. To open the demo manually, run `pnpm --dir tests/e2e start` and visit `http://127.0.0.1:4173`.

The login screen displays the synthetic customer account and one-time code (`demo.customer@corebank.test` / `246810`). The main flow inspects checking and savings, filters activity, creates a payee, reviews a €25.00 EUR transfer with a zero fee, and checks its receipt. A deterministic clock and IDs make state repeatable. Test-only endpoints under `/api/test/` reset fixtures and simulate time advancement, a one-shot rail timeout, a scheduled transfer, and independent ledger inspection. Reset clears sessions and restores the initial balances and payees.

## Mock behavior and coverage

`src/domain.ts` is the isolated mock contract: safe-integer EUR minor units, owner-checked sessions and accounts, customer-scoped idempotency, and append-only balanced debit/credit postings. A pending or scheduled payment reserves available balance without changing current balance; cancellation releases that hold, and posting updates current balance. Repeating an identical customer/key/payload returns the same reference; reusing the key with changed transfer details conflicts.

The browser tests cover the walkthrough, sequential and rapid repeats, changed-payload conflict, independent debit/credit/balance assertions, invalid and expired codes, session expiry, insufficient funds, timeout and retry, cancellation, operations audit, role isolation, reset, keyboard focus, and mobile single-column layout. The `public/` UI is deliberately small and self-contained; it is a runnable synthetic harness rather than a replacement for the foundation-owned app shell or an integration test against production modules.
