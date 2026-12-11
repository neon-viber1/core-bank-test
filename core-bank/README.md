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

## Statements feature

`src/mocks/statements/index.ts` provides customer-owned account listing, UTC calendar-month statements and CSV downloads. Each request requires the exact active customer session object held by the store; copied session fields are not an authorization capability, and modifying a stored session invalidates it. Account ownership is checked again when a statement is read or downloaded. The default service resolves the current repository on every request, so `resetStore()` immediately revokes mounted sessions. Empty months have zero totals and cannot be downloaded. The standalone page mount is `src/features/statements/index.ts`; the app shell can call `mountStatementPage(root, { session })` and include `statements.css` when integrating it. This repository snapshot has no app shell or package manifest, so the feature remains independently mountable.

Run the focused tests and typecheck from this folder:

```sh
node --experimental-strip-types --test src/mocks/repository/index.test.ts src/mocks/statements/index.test.ts src/features/statements/demo-fixtures.test.ts
tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/statements/index.ts src/features/statements/index.ts src/features/statements/demo.ts
```

The headless browser test additionally needs globally installed `esbuild`, `playwright` and Playwright Chromium:

```sh
NODE_PATH="$(npm root --global)" node --test src/features/statements/index.e2e.test.cjs
```
