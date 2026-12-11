# Core Bank Mock Repository

This folder contains a deterministic, in-memory fixture repository. It does not use external storage or connect to banking services.

## Requirements

- Node.js 22.6 or newer.
- pnpm 9 or newer.

## Run the development simulation

From this folder, run:

```sh
pnpm install
pnpm dev
```

Open the local address printed by the development server. The **Simulation** label is always visible. The development-only **Demo controls** panel offers Normal, Empty data, Slow requests, Mock rail timeout and Mock rail failure. Choose Normal to return to regular fixture reads.

Use **Reset demo** to restore the deterministic fixture set and clear all simulated sessions. Reset returns the panel to Normal; sign in again to create a fresh simulated session. Reset also cancels in-flight mock requests so stale work cannot update the reset simulation. The reset control is available only in the development build started with `pnpm dev`.

## Checks

Run the focused tests, typecheck, lint and development/production builds with:

```sh
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

The production build retains the Simulation label and omits the scenario panel and controls. `pnpm test:e2e` runs the keyboard and responsive browser walkthrough in headless Chromium; set `CHROMIUM_PATH` if the browser executable is not named `chromium`.

## Fixture repository

`src/mocks/repository/index.ts` exports `getStore()` and `resetStore()` for the default in-memory repository, plus `createRepository()` for independent instances and `createFreshStore()` for a new fixture graph. Each reset replaces all nested fixture state and clears sessions. Callers must reacquire the store after reset.

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
// Use store only in the mock simulation.
resetStore();
const freshStore = getStore();
```

This repository is a fixture store, not an authorization boundary. Customer-facing simulation reads go through `src/mocks/simulation/index.ts`, which checks the active simulated session and account ownership before applying a scenario. No scenario connects to a live banking or payment service.
