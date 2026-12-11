# Core Bank Simulation — Demo Authentication and Mock Repository

This folder contains an in-memory, simulation-only login adapter and deterministic fixture repository. Authentication, accounts, and records are simulated; no real credentials, identity provider, external storage, or banking services are used.

## Synthetic demo identities

`src/mocks/auth.ts` exposes three fixed identities: Ray Penber (clearly labeled a demo user), Morgan Vale (demo customer), and Demo Operations (synthetic staff). Call `listDemoIdentities()` to display the available identities in a consumer. `beginLogin(identityId)` returns the current challenge and its `demoCodeHint`; the hint is intentionally available only for this simulation.

The fixture repository contains two synthetic customers, Ray Penber and Mara Venn, with seeded accounts, beneficiaries, and an operations identity. These are fixture records in `src/mocks/repository/index.ts`, separate from the authentication adapter's demo identities.

## Code and session rules

- Demo codes are six digits, expire five minutes after issuance, and lock after three incorrect attempts.
- Resend is allowed after a 30-second cooldown. It replaces the challenge and code; resend is permitted for expired or locked challenges, but not consumed ones.
- A code can issue one session only. Beginning another login or resetting the adapter invalidates existing challenges.
- Sessions expire after 30 minutes. Session IDs use browser Web Crypto `getRandomValues()` so they work where `randomUUID()` is unavailable. If cryptographic randomness is unavailable, verification fails without consuming the code. `getSession()` rejects expired sessions and prunes all expired sessions, `signOut(sessionId)` removes only that session, and `authorize()` enforces customer ownership and role requirements.
- `reset()` clears challenge/session state while retaining the fixed demo identities. Challenge IDs remain unique during the process, and each identity receives a code different from its immediately previous code, including across reset. Older codes may recur later, but cannot be used without their invalidated challenge ID.

## Run the authentication tests

The source snapshot does not include the foundation package manifest or shared TypeScript configuration. Run the focused tests with a temporary `pnpm` toolchain outside this repository:

```sh
export CORE_BANK_ROOT="$(pwd)"
mkdir -p /tmp/core-bank-auth-toolchain
cd /tmp/core-bank-auth-toolchain
pnpm init
pnpm add -D tsx@4.23.15 typescript@5.9.3 @types/node@22.20.7
pnpm pkg set 'scripts.test=tsx --test "$CORE_BANK_ROOT"/src/mocks/__tests__/*.test.ts'
pnpm pkg set 'scripts.typecheck=tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --noUnusedLocals --noUnusedParameters --noImplicitOverride --noFallthroughCasesInSwitch --forceConsistentCasingInFileNames --skipLibCheck --types node --typeRoots /tmp/core-bank-auth-toolchain/node_modules/@types "$CORE_BANK_ROOT"/src/mocks/auth.ts "$CORE_BANK_ROOT"/src/mocks/__tests__/auth.test.ts'
pnpm test
pnpm typecheck
```

Tests inject a clock and deterministic code generation. Consumers can create an adapter with `createDemoAuthAdapter({ now, generateCode })`; omit both options for the default simulated behavior.

## Run the repository fixture tests

Requires Node.js 22.6 or newer for the built-in test runner and `--experimental-strip-types` support. From this folder, run:

```sh
node --experimental-strip-types --test src/mocks/repository/index.test.ts
```

With TypeScript 5.4 or newer, typecheck the repository implementation from this folder:

```sh
tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts
```

## Use and reset the repository

`src/mocks/repository/index.ts` exports `getStore()` and `resetStore()` for the default in-memory repository, plus `createRepository()` for independent instances and `createFreshStore()` for a new fixture graph. Each reset replaces all nested fixture state and clears stored sessions. Callers must reacquire the store after reset.

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
// Use store only in the mock simulation.
resetStore();
const freshStore = getStore();
```

This repository is a fixture store, not an authorization boundary. Consumers must enforce session ownership and payment invariants before changing or exposing data.
