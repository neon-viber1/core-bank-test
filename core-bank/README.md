# Core Bank Mock Repository

This folder contains a deterministic, in-memory fixture repository. It does not use external storage or connect to banking services.

## Requirements

- Node.js 22.6 or newer.
- pnpm 10.9.0, pinned through Corepack in `package.json`.

## Run the fixture tests

From this folder, install the local development dependencies and run:

```sh
pnpm install
pnpm test
pnpm lint
pnpm typecheck
pnpm test:e2e
```

The browser test uses Playwright Chromium and runs the feature-owned Vite harness.

## Operations audit feature

The standalone audit view is at `src/features/audit/` and its read-only, role-gated adapter is at `src/mocks/audit/`. The adapter only returns an explicit allowlist of known actors, controlled actions and results, timestamps, and correlation IDs. Call `listAuditRecords(session)` with the active operations session; the session must also be present in the current repository store. Missing, expired, customer, and unregistered sessions receive a generic access-denied error without records. The feature contains no record mutation controls or API methods.

Run `pnpm dev` from this folder to open the feature harness. It seeds one synthetic operations session for local preview only. The query states `?state=loading`, `?state=empty`, `?state=error`, `?state=denied`, and `?state=secrets` exercise feature-owned UI and redaction scenarios; none are authentication flows or live services.

## Use and reset the repository

`src/mocks/repository/index.ts` exports `getStore()` and `resetStore()` for the default in-memory repository, plus `createRepository()` for independent instances and `createFreshStore()` for a new fixture graph. Each reset restores the same deterministic audit fixtures alongside the other fixtures and clears sessions. Callers must reacquire the store after reset.

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
// Use store only in the mock simulation.
resetStore();
const freshStore = getStore();
```

The general fixture repository is not an authorization boundary. Consumers must enforce session ownership and payment invariants before changing or exposing data. The audit adapter independently authorizes each list request for the operations-only view.
