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

The mock repository also exposes `post(legs, options)`, `reserve(accountId, amount)`,
`release(reservationId)`, `getReservations()` and `reverse(postingGroupId)`. Posting legs
use EUR safe-integer minor units and must sum to zero. Reservations reduce available
balance without changing current balance; a posting can consume a matching reservation.
Reversals append opposite legs linked with `reversalOfPostingGroupId`. Failed operations
leave history, balances and reservations unchanged. Ledger history entries and stored
history arrays are immutable; methods return defensive record snapshots. `reset()` and
`resetStore()` restore the deterministic synthetic fixture and clear reservations.

This repository is a fixture store, not an authorization boundary. Callers must authorize
the session and account owner and enforce payment workflow rules before invoking ledger
mutations or exposing records.
