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

`src/mocks/repository/index.ts` exports `getStore()` and `resetStore()` for the default in-memory repository, plus shared `post()`, `reserve()`, `release()`, `getReservations()` and `reverse()` operations. `createRepository()` provides an independent store with the same operations, and `createFreshStore()` creates a new fixture graph. Each reset replaces nested fixture state and clears sessions. Callers must reacquire the store after reset.

```ts
import { getStore, post, reserve, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
const hold = reserve('acct-checking-01', { minor: 2_500, currency: 'EUR' });
post([
  { accountId: 'acct-checking-01', amount: { minor: -2_500, currency: 'EUR' } },
  { accountId: 'acct-checking-02', amount: { minor: 2_500, currency: 'EUR' } },
], { consumeReservationId: hold.id });
resetStore();
const freshStore = getStore();
```

Account balances returned by `getStore()` are detached snapshots; ledger methods are the
only way to change balances in a repository instance. Replacing customers, beneficiaries,
operations users or sessions on a store view updates the backing repository. Posting legs
use EUR safe-integer minor units and must sum to zero. Reservations reduce available balance
without changing current balance; a posting can consume a matching reservation. Reversals
append opposite legs linked with `reversalOfPostingGroupId`. Failed operations leave
history, balances and reservations unchanged. Ledger history entries and stored history
arrays are immutable; methods return defensive record snapshots. `reset()` and `resetStore()` restore the
deterministic synthetic fixture and clear reservations.

Generated posting and reservation IDs are not reused after reset, so stale operation
references cannot target new records. Seeded opening-entry IDs also rotate on reset to
prevent stale reversal requests from matching restored opening postings. The fixture data
and opening balances remain the same.

This repository is a fixture store, not an authorization boundary. Callers must authorize
the session and account owner and enforce payment workflow rules before invoking ledger
mutations or exposing records.
