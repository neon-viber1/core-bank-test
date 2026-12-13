`node core-bank/tests/check-docs.mjs` passed (6 sections, 67 requirements, 2 local links). `node --check` and `git diff --check` passed. `pnpm exec vitest run src/mocks/repository` passed (4 tests). `node --experimental-strip-types --test src/features/transfers/transfer.test.ts` passed (26 tests). I ran plain `pnpm test`: 3 test files fail, 4 pass. The failures come from the merged upstream test setup, not from this change. Vitest collects `node:test` files and `tests/e2e`, which cannot run under Vitest. I did not change those files; the README notes it. I did not run the browser e2e walkthrough or the dev server. No screenshots were captured.

1. Inspect the current core-bank/ tree, package scripts, fixtures and reset implementation; compare every documented command, path and availability claim against those files.
passed: Inspected the merged core-bank tree: package.json scripts (dev, test, test:e2e, build), the repository, transfer module and tests/e2e harness. Ran the documented repository and transfer test commands and they passed. Removed the earlier 'no app' claims and relabeled the walkthrough steps as available or target.

2. Run the focused documentation checks locally, including required sections and resolution of local relative links; run any existing applicable Markdown or documentation checks.
passed: `node core-bank/tests/check-docs.mjs` passed: 6 sections, 67 content requirements, 2 local links (both resolve). `node --check` passed. No Markdown linter is configured. Plain `pnpm test` has 3 failing files because Vitest collects `node:test` and Playwright files; I did not touch those and the README notes it.

3. Where the app and relevant controls exist, run the documented setup and walkthrough locally using synthetic data, including a €25.00 transfer, repeat submission and reset; record observed outcomes and label unavailable steps in the documentation.
incorrect: The portal shell has no sign-in, transfer or reset controls, so the documented walkthrough cannot be run there. I ran the transfer module's own tests (26 pass), which cover repeat submission and a single reservation, and the repository reset test (4 pass). I did not run the browser e2e walkthrough. The README labels shell steps as targets and harness steps as available.

4. Review the screenshot checklist against the five named views and inspect any runnable views locally for synthetic data, Simulation labeling and desktop/mobile preconditions.
passed: The checklist names all five views and the Simulation label, synthetic masked data, text status, focus and mobile layout checks. Of the runnable views I only read the shell source: it has a top-menu navbar and a Simulation banner. I did not launch it, so there was no visual inspection.

5. Review the final diff for scope, broken local links, unsupported claims and accidental real credentials or data.
passed: `git diff` touches only core-bank/README.md and core-bank/tests/check-docs.mjs. No conflict markers remain, `git diff --check` is clean, and local links resolve. The only credential-like values are the harness's published synthetic demo account and code.

Frontend verification: not_applicable
The change is documentation plus a documentation check. It adds no rendered output, so there is nothing to screenshot.