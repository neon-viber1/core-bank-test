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

The login screen displays the synthetic customer account and one-time code (`demo.customer@corebank.test` / `246810`), and permits requesting another simulated code after a 30-second cooldown (the login screen shows the mock bank's response and has no separate browser timer; enforced by the mock bank against its fixed mock clock, which test controls advance, so a direct request or page reload cannot bypass it). It also includes a second synthetic customer, Ray Penber (`ray.penber@corebank.test`), and an operations demo profile. The main flow inspects checking and savings, filters activity, creates a payee, reviews a €25.00 EUR transfer with a zero fee, and checks its receipt. A deterministic clock and IDs make state repeatable. Test-only endpoints under `/api/test/` are served only by a separate loopback listener (port 4174, `CONTROL_PORT`) and are not exposed by the customer-facing server on port 4173. They reset fixtures and simulate time advancement, a one-shot rail timeout, a scheduled transfer, and independent ledger inspection. Reset clears sessions and restores the initial balances, payees, reference reservations, and session validity.

Playwright reports and screenshots are written to `tests/e2e/test-results/` by default, a writable path inside this checkout. Set `ARTIFACT_DIR` to a different writable directory to redirect both outputs, for example `ARTIFACT_DIR=/tmp/core-bank-results pnpm --dir tests/e2e test`. Screenshots use Playwright's per-test output paths, so the documented commands do not require `/state` or any machine-specific directory.

## Mock behavior and coverage

`src/domain.ts` is the isolated mock contract: safe-integer EUR minor units, owner-checked sessions and accounts, customer-scoped idempotency, and append-only balanced debit/credit postings. A pending or scheduled payment reserves available balance without changing current balance; its own hold is excluded when that same payment is posted, cancellation releases the hold, and posting updates current balance. A transfer reference is reserved during review and remains stable if another payment is submitted before confirmation. Repeating an identical customer/key/payload returns the same reference; reusing the key with changed transfer details conflicts.

The browser tests cover the walkthrough, sequential and rapid repeats, exact debit/credit account and EUR amount assertions, changed-payload conflict, pending timeout retry, invalid and expired codes in the UI, session expiry and reset invalidation, insufficient funds, cancellation, operations audit and role isolation, reference stability, customer switching, continuous activity typing, visible keyboard focus, and mobile single-column layout. Screenshots are captured as test outputs. The `public/` UI is deliberately small and self-contained; it is a runnable synthetic harness rather than a replacement for the foundation-owned app shell or an integration test against production modules.
