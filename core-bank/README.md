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

Run the application and its tests from `core-bank/` with the pnpm commands above. No external storage or banking services are used.
