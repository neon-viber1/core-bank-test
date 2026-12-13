With CLAUDECODE and AI_AGENT unset: `pnpm typecheck` passed. `pnpm test` passed 23/23, including the authorization and repository tests. `pnpm build` passed. `pnpm test:e2e` passed 3/3 in headless Chromium (desktop and mobile). `git diff --check` was clean. The preinstalled browser directory was read-only, so I set PLAYWRIGHT_BROWSERS_PATH to a writable directory.

1. Run the available focused pnpm test commands for the authorization contract, mock adapters and protected routes, including own versus cross-customer IDs, denied mutations without side effects, customer versus operations roles, and direct deep links.
passed: `pnpm exec vitest run` via `pnpm test`: 23 tests passed. This covers own versus cross-customer reads and mutations, denied mutations with no side effects, customer versus operations roles, and the 401 cases (missing, expired, signed-out, reset and malformed sessions). No app routes exist, so the route-level deep-link check only covers the protected request helpers.

2. Run the available core-bank/ type-check, lint and relevant existing test scripts using the repository's documented pnpm commands; record any missing scaffold or commands rather than claiming they passed.
passed: `pnpm typecheck` (tsc --noEmit) passed, `pnpm build` passed, and `git diff --check` was clean. The repository has no lint script or lint configuration, so no lint was run.

3. For any runnable frontend route changes, run the route tests and exercise unauthenticated and access-denied states with keyboard navigation in headless Chromium at desktop and mobile sizes; capture screenshots as local review artifacts. Report if the supplied checkout lacks a runnable frontend.
incorrect: The check assumes route changes with unauthenticated and access-denied states to exercise. This change adds none, because the shell has no customer or operations routes to protect. I ran `pnpm test:e2e` instead: 3/3 passed in headless Chromium at desktop and mobile sizes, covering keyboard focus and deep links. I also captured shell screenshots at both sizes; they show the existing shell, not access-denied states.

Frontend verification: captured
This change adds no UI. I ran the existing shell in headless Chromium: e2e tests passed at desktop and mobile sizes, and screenshots at both sizes are attached. They show the existing shell, not new access-denied states.