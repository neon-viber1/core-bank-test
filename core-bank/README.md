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

Use `getStore()` and `resetStore()` for the default repository, or `createRepository()` for an independent instance. A reset replaces the full nested fixture graph, so callers should reacquire the store afterward:

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
resetStore();
const freshStore = getStore();
```

Run the application and its tests from `core-bank/` with the pnpm commands above. No external storage or banking services are used.

This repository is a fixture store, not a general authorization boundary. Use `registerSession()` to add a frozen session claim; transfer submission rejects mutable or expired sessions and checks account and beneficiary ownership on every request.

## Simulated transfers

Transfer submission is available from `src/features/transfers/submit-transfer.ts`. Pass a customer session currently present in the repository, the customer's source account and beneficiary, an EUR amount in safe integer minor units, a customer-scoped idempotency key, and a mock rail. The rail outcome is configured separately with `createMockTransferRail('success' | 'failure' | 'timeout')` in `src/mocks/rail/transfer-rail.ts`; it is never part of the transfer payload.

Repeated submissions with the same customer and key return the original immutable transfer snapshot and reference. A changed source account, beneficiary, or amount is rejected as a conflict against the saved submission payload. Success writes one balanced EUR posting group; failure releases the available-funds reservation without a debit; timeout leaves the transfer pending and the amount reserved. A retry does not resubmit a timed-out transfer. `resetStore()` and `createRepository().reset()` clear transfers and idempotency records together with the fixture data and sessions.

Run the focused feature and repository tests from `core-bank/` with:

```sh
pnpm vitest run src/features/transfers/submit-transfer.test.ts src/mocks/repository/index.test.ts
```
