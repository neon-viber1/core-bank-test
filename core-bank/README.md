# Core Bank Simulation — Demo Authentication

This package provides an in-memory, simulation-only login adapter. It does not use real credentials, an identity provider, or an external service.

## Synthetic demo identities

`src/mocks/auth.ts` exposes three fixed identities: Ray Penber (clearly labeled a demo user), Morgan Vale (demo customer), and Demo Operations (synthetic staff). Call `listDemoIdentities()` to display the available identities in a consumer. `beginLogin(identityId)` returns the current challenge and its `demoCodeHint`; the hint is intentionally available only for this simulation.

## Code and session rules

- Demo codes are six digits, expire five minutes after issuance, and lock after three incorrect attempts.
- Resend is allowed after a 30-second cooldown. It replaces the challenge and code; resend is permitted for expired or locked challenges, but not consumed ones.
- A code can issue one session only. Beginning another login or resetting the adapter invalidates existing challenges.
- Sessions expire after 30 minutes. `getSession()` rejects expired sessions, `signOut(sessionId)` removes only that session, and `authorize()` enforces customer ownership and role requirements.
- `reset()` clears challenge/session state while retaining the fixed demo identities. Challenge IDs and issued codes are not reused by an adapter during its lifetime, including across reset.

## Local use

From `core-bank/`, run `pnpm install`, `pnpm test`, and `pnpm typecheck`. Tests inject a clock and deterministic code generator. Consumers can create an adapter with `createDemoAuthAdapter({ now, generateCode })`; omit both options for the default simulated behavior.
