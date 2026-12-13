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

## Demo controls (development only)

The **Simulation** label is always visible. When the app runs under `pnpm dev` (the Vite development server), a **Demo controls** section appears below the shell. It offers Normal, Empty data, Slow requests, Mock rail timeout and Mock rail failure, one active at a time; choose Normal to return to regular fixture reads. Empty data hides collection results without deleting fixtures or bypassing session and ownership checks.

**Reset demo** restores the deterministic fixture set, clears all simulated sessions, returns the scenario to Normal and cancels in-flight mock requests so stale work cannot update the reset simulation. Sign in again afterwards to create a fresh simulated session. Reset requires the development server: `pnpm build` and `pnpm preview` omit the controls and their scenario-changing entry points, and the build fails if they leak into the production bundle.

## Checks

```sh
pnpm test
pnpm typecheck
pnpm lint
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

Customer-facing simulation reads go through `src/mocks/simulation/index.ts`, which checks the active simulated session and account ownership before applying a scenario. No scenario connects to a live banking or payment service. Run the application and its tests from `core-bank/` with the pnpm commands above.
