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

## Activity feature

The activity feature uses the resettable mock repository and can run independently while the foundation app shell is not present in this checkout. From this folder, install dependencies, build and start the local feature harness:

```sh
pnpm install
pnpm run build
node tools/serve.mjs
```

Open `/activity`. Start a clearly labeled demo customer session to view the activity list. The session lasts 15 minutes and is authorized again for each list or receipt request. The feature's fixture tests use isolated synthetic records and do not change the shared repository fixtures.

Run the feature checks with `pnpm run typecheck`, `pnpm run lint`, `pnpm run test`, and `pnpm run e2e`. Playwright downloads Chromium with `pnpm exec playwright install chromium` when it is not already available.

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
