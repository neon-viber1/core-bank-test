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
