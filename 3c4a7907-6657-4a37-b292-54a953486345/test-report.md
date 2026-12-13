Run with CLAUDECODE and AI_AGENT unset: `pnpm lint` clean, `pnpm typecheck` passed, `pnpm test` 124 passed, `pnpm build` passed, `node tests/check-docs.mjs` passed. `pnpm exec playwright test e2e/statements.spec.ts` passed 3 of 3 in headless Chromium. The four screenshots were captured from the Vite dev server with a separate script (not part of the spec). I did not rerun `pnpm test:e2e` or the `node:test` transfer tests.

1. Run the focused statement and mock-adapter tests with the repository’s pnpm test commands, including the February 2026 +12345, -2500 and +5 minor-unit fixture, expected EUR 123.50 credits, EUR 25.00 debits and EUR 98.50 net, and boundary and account-isolation cases.
passed: pnpm test: 124 passed in 30s. This includes the statement adapter tests with the Feb 2026 fixture (+12345, -2500, +5; EUR 123.50 credits, 25.00 debits, 98.50 net) and the boundary and account-isolation cases.

2. Run tests for empty months, account and month changes, CSV escaping and formula-like text, invalid or unsafe money, expired sessions and cross-customer requests; inspect the generated download contents.
passed: The same pnpm test run covers empty months, account and month changes, CSV escaping and formula neutralisation, unsafe money, expired sessions and cross-customer access. The Playwright download test read the generated CSV and checked the Simulation label, masked account, Credits, Debits and Net rows.

3. Run applicable core-bank type-check, lint and build scripts using the documented local pnpm setup.
passed: pnpm lint exits clean after the check-docs.mjs fix. pnpm typecheck (tsc -b) passed and pnpm build passed. node tests/check-docs.mjs prints 'Documentation check passed: 6 sections, 67 content requirements, 2 local links.'

4. When the frontend is runnable, exercise selection, download, empty and access-denied states in headless Chromium, check keyboard and mobile behavior, and capture desktop and mobile screenshots as review artifacts. Report any missing local integration or test tooling rather than claiming these checks passed.
passed: pnpm exec playwright test e2e/statements.spec.ts: 3 passed in headless Chromium. It covers keyboard focus order, the empty month with the download disabled, the CSV download, denied and expired sessions, and a 390px layout with no horizontal overflow. Desktop, empty, mobile and denied-mobile screenshots were captured. The page is standalone at /src/features/statements/demo.html and is not wired into src/App.tsx.

5. Review the diff for synthetic-only data, authorization on both selection and download, scope limited to core-bank/, and the two external task artifacts.
passed: git status shows only core-bank/tests/check-docs.mjs modified this round, all inside core-bank/. The data is synthetic only. The README merge was reviewed, and the statements code re-checks the session on both selection and download. commit-message.txt and pull-request-title.txt are saved in /state/artifacts.

Frontend verification: captured
The standalone statements page was served by the Vite dev server and exercised in headless Chromium. The four screenshots show the desktop totals, the empty state, the mobile layout and the access-denied state.