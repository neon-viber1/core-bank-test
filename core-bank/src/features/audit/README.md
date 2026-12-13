# Operations audit feature

The audit list and adapter live under `src/features/audit/` and `src/mocks/audit/`. The feature has no dependency on the shared application shell. Its local Vite and Playwright harness, package manifest, and tool configuration are in `src/features/audit/harness/`.

## Requirements

- Node.js 22.6 or newer.
- pnpm 10.9.0 (the feature-owned manifest pins the Corepack version).
- Chromium installed for Playwright.

## Install and verify

From `core-bank/src/features/audit/harness/`, run:

```sh
pnpm install
pnpm exec playwright install chromium
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm test:e2e
```

The browser installation command is required after a fresh install. On a Linux machine missing Chromium system libraries, install those libraries with `pnpm exec playwright install-deps chromium` as well.

Run `pnpm dev` from the harness directory to open the standalone audit view. Its query states `?state=loading`, `?state=empty`, `?state=error`, `?state=denied`, `?state=secrets`, `?state=expiry`, and `?state=reset` are local verification scenarios only.

## Integration and access

Use `mountAuditView` to render the screen and `listAuditRecords(session)` for the read-only list adapter. The adapter accepts only an active session reference issued by `signInOperationsUser` in the mock session authority, which requires the known operations user and the simulated one-time code and sets the session role and expiry itself; adding a session-shaped value to the mutable repository session array does not establish access. A repository reset clears registered sessions. The adapter returns a copy of private fixtures and only the five approved fields; the fixture records are not part of `RepositoryStore`.

The current scoped snapshot has no authentication producer or auth-code logging path. The local harness establishes a demo operations session only for preview. Integrating a future sign-in flow should obtain its session from the authority's sign-in function and should not log codes, credentials, payloads, or audit-sensitive values.
