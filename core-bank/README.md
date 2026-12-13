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

## Accessible mobile journey

The story-owned preview in `src/features/accessibility/` demonstrates keyboard-operable navigation, simulated sign-in, transfer review, recoverable retry and receipt focus. This repository snapshot does not include the foundation-owned application shell, so the feature remains a standalone page rather than an integrated portal route. All behavior and data in the preview are local simulations.

Run its headless Chromium regression from this folder with Node.js 22.6 or newer, TypeScript 5.4 or newer, and Chromium available as `chromium` (or set `CHROMIUM_BIN`):

```sh
node --test src/features/accessibility/accessible-journey.browser.test.mjs
```

The browser test checks keyboard-only sign-in, compact navigation, validation focus, transfer review, recoverable retry and receipt focus at 320px and 375px, plus the wide-screen navigation at 1280px. It exercises reduced motion both disabled and enabled, and checks focus visibility, horizontal overflow, clipped controls and customer-scoped beneficiary visibility. To save its narrow-screen screenshots to a chosen directory, set `CORE_BANK_ARTIFACT_DIR` before running it.

Typecheck the accessible feature with:

```sh
tsc --noEmit --strict --target ES2022 --module ES2022 --moduleResolution bundler --lib ES2022,DOM,DOM.Iterable src/features/accessibility/accessible-journey.ts
```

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
