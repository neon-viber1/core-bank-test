# Core Bank Mock Repository

This folder contains a deterministic, in-memory fixture repository. It does not use external storage or connect to banking services.

## Requirements

- Node.js 22.6 or newer, for the built-in test runner and `--experimental-strip-types` support.
- TypeScript 5.4 or newer to run the optional standalone typecheck with `--module preserve`. No package manifest or shared package configuration is required for the fixture tests.

## Run the fixture tests

From this folder, run:

```sh
node --experimental-strip-types --test src/mocks/repository/index.test.ts src/mocks/repository/transfer.test.ts
```

## Typecheck

With TypeScript available, typecheck the repository implementation from this folder:

```sh
tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts
```

## Use and reset the repository

`src/mocks/repository/index.ts` exports `getStore()` and `resetStore()` for the default in-memory repository, plus `createRepository()` for independent instances and `createFreshStore()` for a new fixture graph. Each reset replaces all nested fixture state and clears sessions. Callers must reacquire the store after reset.

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
// Use store only in the mock simulation.
resetStore();
const freshStore = getStore();
```

## Submit demo transfers

`createRepository({ limits, clock })` configures per-instance transfer limits and an optional trusted clock. Defaults are 100,000 EUR minor units (€1,000) per payment and 500,000 EUR minor units (€5,000) per customer per UTC calendar day. These are configurable demo assumptions, not production banking rules. Exact limits are accepted. Both limits include the explicitly supplied, nonnegative fee; this mock does not calculate fees. The default clock uses the current system time; tests can inject a deterministic clock. Callers cannot choose submission or transition timestamps.

Register a customer session in `getStore().sessions` before submitting. `submitTransfer()` checks the session expiry against the repository clock, source-account and beneficiary ownership, EUR money values, limits, and the source account's fee-inclusive available balance. A submission is pending, or scheduled when `scheduledFor` is supplied. Scheduled timestamps cannot be in the past, and a scheduled payment cannot move to pending or posted before its due timestamp. A scheduled payment counts against the UTC day of its scheduled timestamp; other payments count against their submission UTC day from the repository clock. Scheduled, pending and posted payments consume that day's customer-wide capacity across accounts. Failed and cancelled payments release it, and reversal releases capacity on the original counted day. Status transition timestamps also come from the repository clock.

The customer/idempotency-key pair is scoped per repository. An identical retry returns a detached snapshot of its original payment and reference even after a status change; a different payload conflicts. Money values are compared by currency and minor-unit value, independent of object property order. `transitionTransfer()` supports scheduled-to-pending/failed/cancelled, pending-to-posted/failed/cancelled, and posted-to-reversed transitions. Same-state retries are idempotent. Returned payment records are detached snapshots; changing one does not alter repository state. Reservations reduce available balance on submission. Posting debits current balance and appends a balanced clearing posting; failure or cancellation releases the reservation; reversal appends compensating balanced postings.

Reset replaces all fixture data, payments, and idempotency state with deterministic initial data. Transfer validation and mutation are synchronous within one repository instance, so concurrent calls in this single-process mock cannot pass the same capacity or balance check. This is not a distributed transaction guarantee.

The fixture store remains publicly mutable through `getStore()`. Direct mutation bypasses transfer authorization, limit checks, reservations, idempotency, and ledger invariants; this repository is not an authorization boundary.
