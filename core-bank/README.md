# Core Bank Simulation

A standalone React and TypeScript shell for a fictional banking portal. All activity is simulated. Do not use real credentials or expect real banking or payment connections.

## Requirements and run

- Node.js `^22.22.2`, `^24.15.0`, or `>=26.0.0` (the supported versions declared by the locked dependencies)
- pnpm 9.14.2 or newer

## Run locally

From this directory:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Vite prints the local URL after the development server starts.

## Beneficiaries (simulation)

The beneficiary screen is a standalone Vite page at `/src/features/beneficiaries/index.html` (the Beneficiaries section of the portal links to it). It uses `src/mocks/coreBankMock.ts`, which starts with deterministic sample beneficiaries and a demo customer session; reloading the page resets the data. Calling `CoreBankMock.reset()` restores the same fixture set and invalidates all current sessions. Customer sessions expire after one hour by default, and the page then shows a recoverable "session expired" state.

Simulated beneficiary account identifiers must contain 5–34 letters or numbers after spaces are removed. This is input validation only; identifiers are not checked against a bank. Displayed identifiers are masked to their final four characters. Payments to inactive beneficiaries are rejected, and pending payments are rechecked before execution.

## Checks

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm test:transfers
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

`pnpm test:e2e` (alias `pnpm e2e`) runs the shell checks and the beneficiary checks in Chromium at desktop and mobile sizes. Playwright stores test output under the project-local `test-results/` directory; set `PLAYWRIGHT_OUTPUT_DIR` to use a different writable location, and `SCREENSHOT_DIR` for the beneficiary screenshots. `pnpm test:transfers` runs the Node test runner suite for the transfer module (Node.js 22.6 or newer).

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

### Sign-in and session recovery screens

`src/features/auth/` holds the sign-in UI. It is not mounted by the app shell yet; `src/features/auth/index.html` is a standalone harness (`pnpm dev`, then open `/src/features/auth/index.html`, optionally with `?path=/accounts`).

- Demo accounts come from `listDemoIdentities()`. The demo code hint is displayed for the simulation only.
- Deep links: a protected path without a valid session redirects to `/sign-in?returnTo=<path>`. After sign-in the user returns to that path. Only in-app paths are accepted (`sanitizeReturnTo`); external, protocol-relative or malformed values fall back to `/`.
- `SessionStore` is the single owner of the client session id, used by the login success path, sign-out, expiry handling and `guardRoute`.
- Screens: code entry with invalid, expired and locked messages, a resend button disabled during the cooldown, a session-expired screen and sign-out.
- The cooldown, code lifetime, attempt limit and session lifetime are the adapter's configured defaults (30 seconds, five minutes, three attempts, 30 minutes).

## Fixture repository

`src/mocks/repository/index.ts` provides a deterministic in-memory fixture repository. It includes two synthetic customers, three masked accounts, two beneficiaries, an operations user and seeded identifiers such as `acct-checking-01`. `resetStore()` restores the same fixture state and clears simulated sessions. The repository is a fixture store, not an authorization boundary: consumers must enforce session ownership and payment invariants before changing or exposing data.

`getStore()` and `resetStore()` operate on the default repository; `createRepository()` creates an independent instance and `createFreshStore()` a new fixture graph. A reset replaces the full nested fixture graph, so callers should reacquire the store afterward:

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
resetStore();
const freshStore = getStore();
```

## Account overview

`src/features/account-overview/` renders masked checking and savings accounts, available and current EUR balances, and recent activity. It reads from the fixture-backed adapter in `src/mocks/accounts/adapter.ts`, which authorizes each request by session role, expiry and account owner. Account ids, owners and masks come from the shared repository; overview balances and activity are local deterministic fixtures.

`adapter.reset()` restores the seeded fixtures, scenario and injected failures. The component is not mounted in the portal shell; it is covered by its colocated tests (`pnpm test`). The existing repository fixture test still runs with `node --experimental-strip-types --test src/mocks/repository/index.test.ts`.
