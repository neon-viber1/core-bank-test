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

This repository is a fixture store, not an authorization boundary. Consumers must enforce session ownership and payment invariants before changing or exposing data.

## Account overview

`src/features/account-overview/` renders masked checking and savings accounts, available and current EUR balances, and recent activity. It reads from the fixture-backed adapter in `src/mocks/accounts/adapter.ts`, which authorizes each request by session role, expiry and account owner. Account ids, owners and masks come from the shared repository; overview balances and activity are local deterministic fixtures.

Install with `pnpm install`, then use `pnpm test`, `pnpm typecheck`, `pnpm build` and `pnpm dev`. `adapter.reset()` restores the seeded fixtures, scenario and injected failures. The dev entry `src/main.tsx` is only a harness (`?scenario=empty-accounts|empty-activity`, `?fail=1`, `?role=operations`); the portal shell is not part of this change. The existing repository fixture test still runs with `node --experimental-strip-types --test src/mocks/repository/index.test.ts`.
