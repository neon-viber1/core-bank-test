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

## Statements feature

`src/mocks/statements/index.ts` provides customer-owned account listing, UTC calendar-month statements and CSV downloads. After simulated sign-in, call `issueStatementSession(store, sessionData)` and pass the returned opaque capability to the statement page. The store retains only a frozen session record, not that capability, so reading or reconstructing records through `getStore()` cannot authorize a request. Authorization data is snapshotted at issuance, independent of when the statement service is created; newly issued sessions work immediately. Account ownership and expiry are checked on every statement read and download. The default service resolves the current repository on every request, so `resetStore()` revokes old capabilities while newly issued sessions can use the mounted service. Empty months have zero totals and cannot be downloaded. The standalone page mount is `src/features/statements/index.ts`; the app shell can call `mountStatementPage(root, { session })` and include `statements.css` when integrating it. The feature is not yet wired into `src/App.tsx`, so it remains independently mountable.

Focused unit tests for the statement adapter and demo fixtures run with `pnpm test`. The headless browser checks live in `e2e/statements.spec.ts` and run with `pnpm test:e2e`; they open the standalone page at `/src/features/statements/demo.html` on the Vite server.

Run the application and its tests from `core-bank/` with the pnpm commands above. No external storage or banking services are used.
