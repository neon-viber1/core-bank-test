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
node --experimental-strip-types --test src/mocks/repository/index.test.ts src/mocks/repository/transfer.test.ts
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

`pnpm test:e2e` runs the shell checks in Chromium at desktop and mobile sizes. Playwright stores test output under the project-local `test-results/` directory; set `PLAYWRIGHT_OUTPUT_DIR` to use a different writable location.

## Shared mock contracts

The interfaces in `src/shared/contracts.ts` define future boundaries for authentication/session, accounts and activity, beneficiaries, transfers, operations audit and simulation reset. `Money` in `src/shared/money.ts` represents EUR using safe-integer minor units; use `createMoney` to validate values. Demo sessions carry a customer ID, role and expiry. Payment statuses are `scheduled`, `pending`, `posted`, `failed`, `cancelled` and `reversed`, with timestamped transitions.

These interfaces do not implement authentication, feature adapters, transfer processing or payment behavior. Future adapters must authorize every request against the session and object owner; use atomic, append-only double-entry postings that sum to zero per currency; reduce available balance for pending outbound payments while changing current balance only on posting; and scope transfer idempotency keys by customer, returning a conflict for a different payload.

## Fixture repository

`src/mocks/repository/index.ts` provides a deterministic in-memory fixture repository. It includes two synthetic customers, three masked accounts, two beneficiaries, an operations user and seeded identifiers such as `acct-checking-01`. `resetStore()` restores the same fixture state and clears simulated sessions. The repository is a fixture store, not an authorization boundary: consumers must enforce session ownership and payment invariants before changing or exposing data.

Use `getStore()` and `resetStore()` for the default repository, or `createRepository()` for an independent instance. A reset replaces the full nested fixture graph, so callers should reacquire the store afterward:

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
resetStore();
const freshStore = getStore();
```

## Submit demo transfers

`createRepository({ limits, clock })` configures per-instance transfer limits and an optional trusted clock. Defaults are 100,000 EUR minor units (€1,000) per payment and 500,000 EUR minor units (€5,000) per customer per UTC calendar day. These are configurable demo assumptions, not production banking rules. Exact limits are accepted. Both limits include the explicitly supplied, nonnegative fee; this mock does not calculate fees. The default clock uses the current system time; tests can inject a deterministic clock. Callers cannot choose submission or transition timestamps.

Register a customer session in `getStore().sessions` before submitting. `submitTransfer()` checks the session expiry against the repository clock, source-account and beneficiary ownership, EUR money values, limits, and the source account's fee-inclusive available balance. A submission is pending, or scheduled when `scheduledFor` is supplied. Scheduled timestamps cannot be in the past, and a scheduled payment cannot move to pending or posted before its due timestamp. A scheduled payment counts against the UTC day of its scheduled timestamp; other payments count against their submission UTC day from the repository clock. Scheduled, pending and posted payments consume that day's customer-wide capacity across accounts. Failed and cancelled payments release it, and reversal releases capacity on the original counted day. Status transition timestamps also come from the repository clock.

The customer/idempotency-key pair is scoped per repository. An identical retry returns a detached snapshot of its original payment and reference even after a status change; a different payload conflicts. Money values are compared by currency and minor-unit value, independent of object property order. `transitionTransfer()` supports scheduled-to-pending/failed/cancelled, pending-to-posted/failed/cancelled, and posted-to-reversed transitions. Same-state retries are idempotent. Returned payment records are detached snapshots; changing one does not alter repository state. Reservations reduce available balance on submission. Posting debits current balance and appends a balanced clearing posting; failure or cancellation releases the reservation; reversal appends compensating balanced postings.

Reset replaces all fixture data, payments, and idempotency state with deterministic initial data. Transfer validation and mutation are synchronous within one repository instance, so concurrent calls in this single-process mock cannot pass the same capacity or balance check. This is not a distributed transaction guarantee.

The fixture store remains publicly mutable through `getStore()`. Direct mutation bypasses transfer authorization, limit checks, reservations, idempotency, and ledger invariants; this repository is not an authorization boundary.
Run the application and its tests from `core-bank/` with the pnpm commands above. No external storage or banking services are used.
