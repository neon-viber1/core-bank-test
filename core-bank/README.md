# Core Bank Simulation — Demo Authentication

This package provides an in-memory, simulation-only login adapter. It does not use real credentials, an identity provider, or an external service.

## Synthetic demo identities

`src/mocks/auth.ts` exposes three fixed identities: Ray Penber (clearly labeled a demo user), Morgan Vale (demo customer), and Demo Operations (synthetic staff). Call `listDemoIdentities()` to display the available identities in a consumer. `beginLogin(identityId)` returns the current challenge and its `demoCodeHint`; the hint is intentionally available only for this simulation.

## Code and session rules

- Demo codes are six digits, expire five minutes after issuance, and lock after three incorrect attempts.
- Resend is allowed after a 30-second cooldown. It replaces the challenge and code; resend is permitted for expired or locked challenges, but not consumed ones.
- A code can issue one session only. Beginning another login or resetting the adapter invalidates existing challenges.
- Sessions expire after 30 minutes. Session IDs use browser Web Crypto `getRandomValues()` so they work where `randomUUID()` is unavailable. If cryptographic randomness is unavailable, verification fails without consuming the code. `getSession()` rejects expired sessions and prunes all expired sessions, `signOut(sessionId)` removes only that session, and `authorize()` enforces customer ownership and role requirements.
- `reset()` clears challenge/session state while retaining the fixed demo identities. Challenge IDs remain unique during the process, and each identity receives a code different from its immediately previous code, including across reset. Older codes may recur later, but cannot be used without their invalidated challenge ID.

## Local use

The source snapshot does not include the foundation package manifest or shared TypeScript configuration, so this story does not add either. Run the focused tests with a temporary toolchain outside the repository:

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

Tests inject a clock and deterministic code generator. Consumers can create an adapter with `createDemoAuthAdapter({ now, generateCode })`; omit both options for the default simulated behavior.
