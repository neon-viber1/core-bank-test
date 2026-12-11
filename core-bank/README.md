# Core Bank Simulation

This app is a local, synthetic banking simulation. No real accounts or payment services are used. Its deterministic in-memory repository does not use external storage or connect to banking services.

## Requirements and run

- Node.js 22.6 or newer.
- From this directory, run `pnpm install`, then `pnpm dev`. The beneficiary screen opens at the local Vite address.

## Mock behavior

The in-memory mock starts with deterministic sample beneficiaries and a demo customer session. Reloading the app resets the data. Calling `CoreBankMock.reset()` restores the same fixture set and invalidates all current sessions. Customer sessions expire after one hour by default.

Simulated beneficiary account identifiers must contain 5–34 letters or numbers after spaces are removed. This is input validation only; identifiers are not checked against a bank. Displayed identifiers are masked to their final four characters. Payments to inactive beneficiaries are rejected, and pending payments are rechecked before execution.

`src/mocks/repository/index.ts` exports `getStore()` and `resetStore()` for the default in-memory repository, plus `createRepository()` for independent instances and `createFreshStore()` for a new fixture graph. Each reset replaces all nested fixture state and clears sessions; callers must reacquire the store after reset.

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
resetStore();
const freshStore = getStore();
```

This repository is a fixture store, not an authorization boundary: consumers must enforce session ownership and payment invariants before changing or exposing data.

## Checks

- `pnpm test` runs focused mock contract tests.
- `pnpm e2e` runs the browser interaction tests (install Chromium first with `pnpm exec playwright install chromium`).
- `pnpm typecheck`, `pnpm lint`, and `pnpm build` check the app.
- The fixture repository tests can also run directly with `node --experimental-strip-types --test src/mocks/repository/index.test.ts`; this requires Node.js 22.6 or newer. A standalone typecheck is `tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts`, using TypeScript 5.4 or newer.
