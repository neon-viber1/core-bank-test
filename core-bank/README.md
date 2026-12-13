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
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

`pnpm test:e2e` runs the shell checks in Chromium at desktop and mobile sizes. Playwright stores test output under the project-local `test-results/` directory; set `PLAYWRIGHT_OUTPUT_DIR` to use a different writable location.

## Shared mock contracts

The interfaces in `src/shared/contracts.ts` define future boundaries for authentication/session, accounts and activity, beneficiaries, transfers, operations audit and simulation reset. `Money` in `src/shared/money.ts` represents EUR using safe-integer minor units; use `createMoney` to validate values. Demo sessions carry a customer ID, role and expiry. Payment statuses are `scheduled`, `pending`, `posted`, `failed`, `cancelled` and `reversed`, with timestamped transitions.

Future adapters must authorize every request against the session and object owner; use atomic, append-only double-entry postings that sum to zero per currency; reduce available balance for pending outbound payments while changing current balance only on posting; and scope transfer idempotency keys by customer, returning a conflict for a different payload.

## Demo authentication

`src/mocks/auth.ts` is an in-memory, simulation-only login adapter. No real credentials, identity provider, external storage, or banking services are used.

### Synthetic demo identities

It exposes three fixed identities: Ray Penber (clearly labeled a demo user), Morgan Vale (demo customer), and Demo Operations (synthetic staff). Call `listDemoIdentities()` to display the available identities in a consumer. `beginLogin(identityId)` returns the current challenge and its `demoCodeHint`; the hint is intentionally available only for this simulation.

The fixture repository contains two synthetic customers, Ray Penber and Mara Venn, with seeded accounts, beneficiaries, and an operations identity. These records live in `src/mocks/repository/index.ts`, separate from the authentication adapter's demo identities.

### Code and session rules

- Demo codes are six digits, expire five minutes after issuance, and lock after three incorrect attempts.
- Resend is allowed after a 30-second cooldown. It replaces the challenge and code; resend is permitted for expired or locked challenges, but not consumed ones.
- A code can issue one session only. Beginning another login or resetting the adapter invalidates existing challenges.
- Sessions expire after 30 minutes. Session IDs use browser Web Crypto `getRandomValues()` so they work where `randomUUID()` is unavailable. If cryptographic randomness is unavailable, verification fails without consuming the code. `getSession()` rejects expired sessions and prunes all expired sessions, `signOut(sessionId)` removes only that session, and `authorize()` enforces customer ownership and role requirements.
- `reset()` clears challenge/session state while retaining the fixed demo identities. Challenge IDs remain unique during the process, and each identity receives a code different from its immediately previous code, including across reset. Older codes may recur later, but cannot be used without their invalidated challenge ID.

Tests inject a clock and deterministic code generation. Consumers can create an adapter with `createDemoAuthAdapter({ now, generateCode })`; omit both options for the default simulated behavior.

## Fixture repository

`src/mocks/repository/index.ts` provides a deterministic in-memory fixture repository. It includes two synthetic customers, three masked accounts, two beneficiaries, an operations user and seeded identifiers such as `acct-checking-01`. `resetStore()` restores the same fixture state and clears simulated sessions. The repository is a fixture store, not an authorization boundary: consumers must enforce session ownership and payment invariants before changing or exposing data.

`getStore()` and `resetStore()` operate on the default repository; `createRepository()` creates an independent instance and `createFreshStore()` a new fixture graph. A reset replaces the full nested fixture graph, so callers should reacquire the store afterward:

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
resetStore();
const freshStore = getStore();
```

`src/auth/authorization.ts` provides the shared simulated-session contract for protected mock request boundaries: it returns `401 unauthenticated` for absent, malformed, signed-out, reset, or expired sessions and `403 access_denied` for role or ownership failures. Resource helpers compare the session with the owner on the stored resource and filter collections by stored owner. Resolve the current session from the session source on every request. No customer or operations route/adapters exist in this scaffold yet, so the helpers are ready for those feature integrations but are not wired to a UI route.

Authorization tests run with the fixture tests:

```sh
pnpm exec vitest run src/mocks/repository/index.test.ts src/auth/authorization.test.ts
```

Run the application and its tests from `core-bank/` with the pnpm commands above. No external storage or banking services are used.
