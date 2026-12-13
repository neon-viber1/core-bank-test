# Core Bank Simulation

A standalone React and TypeScript shell for a fictional banking portal. All activity is simulated. Do not use real credentials or expect real banking or payment connections.

## Requirements

- Node.js `^22.22.2`, `^24.15.0`, or `>=26.0.0` (the supported versions declared by the locked dependencies)
- pnpm 9.14.2 or newer

## Run locally

From this directory:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Vite prints the local URL after the development server starts.

## Checks

```sh
pnpm test
pnpm typecheck
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

`pnpm test` runs the shell, mock repository, payment lifecycle and payment-history view tests in Vitest. `pnpm test:e2e` runs the shell checks in Chromium at desktop and mobile sizes. Playwright stores test output under the project-local `test-results/` directory; set `PLAYWRIGHT_OUTPUT_DIR` to use a different writable location.

## Shared mock contracts

The interfaces in `src/shared/contracts.ts` define future boundaries for authentication/session, accounts and activity, beneficiaries, transfers, operations audit and simulation reset. `Money` in `src/shared/money.ts` represents EUR using safe-integer minor units; use `createMoney` to validate values. Demo sessions carry a customer ID, role and expiry. Payment statuses are `scheduled`, `pending`, `posted`, `failed`, `cancelled` and `reversed`, with timestamped transitions.

These interfaces do not implement authentication, feature adapters, transfer processing or payment behavior. Future adapters must authorize every request against the session and object owner; use atomic, append-only double-entry postings that sum to zero per currency; reduce available balance for pending outbound payments while changing current balance only on posting; and scope transfer idempotency keys by customer, returning a conflict for a different payload.

## Fixture repository

`src/mocks/repository/index.ts` exports `getStore()` and `resetStore()` for the default in-memory repository, plus `getRepository()`, `createRepository()` for independent instances, and `createFreshStore()` for a new fixture graph. Authenticate the synthetic customer fixtures with `repository.authenticate(customerId, oneTimeCode)` (`246810` for Ray and `135790` for Mara); revoke sessions with `repository.revokeSession(session)`. Reset revokes every issued session. Repository reads return detached snapshots with payment and session collections redacted. Independent repositories provide a deterministic UTC clock beginning at `2026-01-15T10:00:00.000Z`; their test-only `advanceTime(milliseconds)` control is not available from the default shared repository or payment service. Reset restores the fixture and clock.

Use `getStore()` and `resetStore()` for the default repository, or `createRepository()` for an independent instance. A reset replaces the full nested fixture graph, so callers should reacquire the store afterward:

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
resetStore();
const freshStore = getStore();
```

## Payment lifecycle

`src/mocks/payments/index.ts` exports `createPaymentService(repository?)` for simulated submissions, due processing, settlement, cancellation, reversal, and owner-authorized payment history. Due processing requires an active customer session and processes only that customer's due payments. Customer payment reads and mutations require the active owner session. Omitting the repository uses the default resettable mock. Immediate submissions reserve available funds in pending status; future payments reserve when they become due. Scheduled times require valid calendar dates and no finer precision than milliseconds. Settlement and reversal use append-only, balanced ledger entries. Payment references and transition history are synthetic and reset with the repository.

`src/features/payments/history.ts` exports `mountPaymentHistory(root, options)` as a framework-independent payment history view. It renders each status as text with ordered timestamps and exposes cancellation with a native keyboard-operable button only while scheduled or pending. Supply owner-authorized service methods through the options callbacks.

The public repository interface exposes detached fixture snapshots; payment records and live sessions are available only through the authorized payment service and authentication methods.

Run the application and its tests from `core-bank/` with the pnpm commands above. No external storage or banking services are used.
