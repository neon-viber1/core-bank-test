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

Run the payment lifecycle and repository tests together with:

```sh
node --experimental-strip-types --test src/mocks/repository/index.test.ts src/mocks/payments/index.test.ts
```

Run the payment-history view regressions with the service and repository tests:

```sh
node --experimental-strip-types --test src/mocks/repository/index.test.ts src/mocks/payments/index.test.ts src/features/payments/history.test.ts
```

The Chromium keyboard-flow test requires Playwright, an installed Chromium browser, and TypeScript 5.7 or newer. Run it with:

```sh
node --test src/features/payments/history.browser.test.mjs
```

Set `NODE_PATH` if Playwright is installed outside the normal Node module lookup paths. Set `PAYMENT_HISTORY_SCREENSHOT_DIR` to save desktop and mobile screenshots.

## Typecheck

With TypeScript available, typecheck the repository implementation from this folder:

```sh
tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts src/mocks/payments/index.ts src/features/payments/history.ts
```

## Use and reset the repository

`src/mocks/repository/index.ts` exports `getStore()` and `resetStore()` for the default in-memory repository, plus `getRepository()`, `createRepository()` for independent instances, and `createFreshStore()` for a new fixture graph. Create immutable demo sessions with `repository.createSession(customerId, role, expiresAt)` and revoke them with `repository.revokeSession(session)`; reset revokes every issued session. A repository provides a deterministic UTC clock beginning at `2026-01-15T10:00:00.000Z`; `advanceTime(milliseconds)` moves it forward, and reset restores the fixture, clock, and empty session/payment collections. Callers must reacquire the store after reset.

`src/mocks/payments/index.ts` exports `createPaymentService(repository?)` for simulated submissions, due processing, settlement, cancellation, reversal, and owner-authorized payment history. Due processing requires an active operations session and returns only the number processed; customer payment reads and mutations require the active owner session. Omitting the repository uses the default resettable mock. Immediate submissions reserve available funds in pending status; future payments reserve when they become due. Scheduled times require valid calendar dates and no finer precision than milliseconds. Settlement and reversal use append-only, balanced ledger entries. Payment references and transition history are synthetic and reset with the repository.

`src/features/payments/history.ts` exports `mountPaymentHistory(root, options)` as a framework-independent payment history view. It renders each status as text with ordered timestamps and exposes cancellation with a native keyboard-operable button only while scheduled or pending. Supply owner-authorized service methods through the options callbacks.

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
// Use store only in the mock simulation.
resetStore();
const freshStore = getStore();
```

This repository is a fixture store, not an authorization boundary. Consumers must enforce session ownership and payment invariants before changing or exposing data.
