18 focused tests, strict TypeScript check, Chromium E2E, and `git diff --check` passed. No pnpm manifest, lint configuration, CI workflow, or standalone build script exists in this repository snapshot. Runtime versions: Node.js 22.24.0 and TypeScript 5.9.3; detailed results and reproductions are in the listed artifacts. The base revision does not contain the statement feature; the reported behaviors were reproduced through the pre-review HEAD service API before changes in this round.

1. Run the focused statement and mock-adapter tests with the repository’s pnpm test commands, including the February 2026 +12345, -2500 and +5 minor-unit fixture, expected EUR 123.50 credits, EUR 25.00 debits and EUR 98.50 net, and boundary and account-isolation cases.
passed: Ran `node --experimental-strip-types --test src/mocks/repository/index.test.ts src/mocks/statements/index.test.ts src/features/statements/demo-fixtures.test.ts` on Node.js 22.24.0: 18 tests passed, including February 2026 EUR 123.50 credits, EUR 25.00 debits, EUR 98.50 net, UTC boundaries, and account isolation. The repository has no pnpm manifest; its README documents the Node test runner.

2. Run tests for empty months, account and month changes, CSV escaping and formula-like text, invalid or unsafe money, expired sessions and cross-customer requests; inspect the generated download contents.
passed: The 18 focused tests cover empty months, selection changes, CSV escaping and formula-like text, invalid/unsafe money, expiry, copied or mutated sessions, cross-customer requests, reset revocation, and balanced demo entries. Chromium downloaded and inspected CSV contents and verified empty-state download is disabled.

3. Run applicable core-bank type-check, lint and build scripts using the documented local pnpm setup.
passed: Strict TypeScript 5.9.3 check passed for the statement service, feature, demo, and fixtures. Repository inventory found no pnpm scripts, lint configuration, CI workflow, or separate build script.

4. When the frontend is runnable, exercise selection, download, empty and access-denied states in headless Chromium, check keyboard and mobile behavior, and capture desktop and mobile screenshots as review artifacts. Report any missing local integration or test tooling rather than claiming these checks passed.
passed: Headless Chromium E2E passed for keyboard focus, account/month selection, download, empty and denied states, reset revocation, and mobile overflow with long unbroken text. Captured desktop, mobile, and long-description mobile screenshots.

5. Review the diff for synthetic-only data, authorization on both selection and download, scope limited to core-bank/, and the two external task artifacts.
passed: Changes are limited to `core-bank/`, use synthetic repository ledger rows, and enforce stored-session identity, ownership, and active-session checks on listing, reading, and downloading. Reproductions against pre-review HEAD confirmed copied/mutated sessions and stale post-reset downloads were previously accepted; the base revision lacks the statement feature. Commit-message, PR-title, PR-description, and verification artifacts are saved.

Frontend verification: captured
Rendered and exercised the statement page in headless Chromium; screenshots show desktop/mobile selection and totals, with a separate mobile capture demonstrating long-description wrapping.