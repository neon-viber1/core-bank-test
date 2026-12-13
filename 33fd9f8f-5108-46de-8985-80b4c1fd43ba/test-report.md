With CLAUDECODE and AI_AGENT unset: `pnpm typecheck` passed. Root `pnpm lint` passed after the ignore change; before it, it failed with the parser error. `pnpm test` passed with 20 files and 209 tests, including the audit adapter and feature tests. In the harness, `pnpm typecheck`, `pnpm lint` and `pnpm test:e2e` all passed; the E2E run was 5 headless Chromium tests covering filtering, keyboard use, mobile cards, states, secret exclusion, reset and expiry.

1. Run the focused local adapter tests with pnpm: confirm operations access and denial for missing, expired, and customer sessions, including direct adapter calls and no records in denial responses.
passed: `pnpm test` passed, 209 tests. src/mocks/audit/index.test.ts passed (6 tests). It covers direct adapter calls and denial for missing, expired, customer, forged and cloned sessions, and denial responses carry no records.

2. Run focused tests for case-insensitive filtering of actor, action, result, timestamp, and correlation ID; cover a matching query, no matches, loading, and error states.
passed: src/features/audit/index.test.ts passed under `pnpm test`. Harness E2E test 1 filters every displayed field case-insensitively, and test 2 covers loading, empty, error and access-denied states.

3. Inject a synthetic mock code and sensitive fields into relevant authentication and audit inputs; inspect captured audit records, responses, rendered audit content, console output, and errors to confirm the values and raw payload do not appear.
passed: Harness E2E test 3 (secrets not in correlation IDs, content, console or errors) and the adapter sanitization tests passed.

4. Run reset and read-only regression tests: confirm the same synthetic audit fixtures return after reset and that the view-facing API and UI offer no mutation path.
passed: The adapter reset test and harness E2E test 4 (clears cached records after session expiry or reset) passed. The adapter and view expose only a list function, with no mutation path.

5. Run the repository's applicable local TypeScript, lint, and focused test commands with pnpm. Use the existing application or feature-owned harness to exercise the view in headless Chromium, check keyboard navigation and desktop/mobile layouts, and capture screenshots as artifacts without regenerating shared visual baselines.
passed: `pnpm typecheck` and root `pnpm lint` passed. `pnpm test` passed with 209 tests. Harness typecheck, lint and 5 Chromium E2E tests passed. Desktop and mobile screenshots were saved to /state/artifacts, and no shared visual baselines were regenerated. Node/TypeScript versions were not recorded; the repo's pinned TypeScript is 6.0.3.

Frontend verification: captured
The audit view ran in its feature-owned Vite harness and was exercised in headless Chromium. The E2E run saved desktop and mobile screenshots showing the five-field list, filter and mobile cards.