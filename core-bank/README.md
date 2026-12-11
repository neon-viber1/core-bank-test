# Core Bank Mock Repository

This folder contains a deterministic, in-memory fixture repository. It does not use external storage or connect to banking services.

## Requirements

- Node.js 22.6 or newer, for the built-in test runner and `--experimental-strip-types` support.
- TypeScript 5.4 or newer to run the optional standalone typecheck with `--module preserve`. No package manifest or shared package configuration is required for the fixture tests.

## Run the fixture tests

From this folder, run:

```sh
node --experimental-strip-types --test src/mocks/repository/index.test.ts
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

This repository is a fixture store, not a general authorization boundary. Use `registerSession()` to add a frozen session claim; transfer submission rejects mutable or expired sessions and checks account and beneficiary ownership on every request.

## Simulated transfers

Transfer submission is available from `src/features/transfers/submit-transfer.ts`. Pass a customer session currently present in the repository, the customer's source account and beneficiary, an EUR amount in safe integer minor units, a customer-scoped idempotency key, and a mock rail. The rail outcome is configured separately with `createMockTransferRail('success' | 'failure' | 'timeout')` in `src/mocks/rail/transfer-rail.ts`; it is never part of the transfer payload.

Repeated submissions with the same customer and key return the original immutable transfer snapshot and reference. A changed source account, beneficiary, or amount is rejected as a conflict against the saved submission payload. Success writes one balanced EUR posting group; failure releases the available-funds reservation without a debit; timeout leaves the transfer pending and the amount reserved. A retry does not resubmit a timed-out transfer. `resetStore()` and `createRepository().reset()` clear transfers and idempotency records together with the fixture data and sessions.

Run the focused feature and repository tests from `core-bank/` with:

```sh
node --experimental-strip-types --test src/features/transfers/submit-transfer.test.ts src/mocks/repository/index.test.ts
```
