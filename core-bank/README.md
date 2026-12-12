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
tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts src/auth/authorization.ts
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

This repository is a fixture store. `src/auth/authorization.ts` provides the shared simulated-session contract for protected mock request boundaries: it returns `401 unauthenticated` for absent, malformed, signed-out, reset, or expired sessions and `403 access_denied` for role or ownership failures. Resource helpers compare the session with the owner on the stored resource and filter collections by stored owner. Resolve the current session from the session source on every request. No customer or operations route/adapters exist in this scaffold yet, so the helpers are ready for those feature integrations but are not wired to a UI route.

Authorization tests run with the fixture tests:

```sh
node --experimental-strip-types --test src/auth/authorization.test.ts
```
