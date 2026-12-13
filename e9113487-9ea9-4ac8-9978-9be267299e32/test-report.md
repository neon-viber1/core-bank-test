With CLAUDECODE and AI_AGENT unset: `pnpm test` ran 4 files, 17 tests, all passed after the vitest exclusion (before it, 1 file failed on the node:test import; the same failure appeared with my edits stashed). `pnpm typecheck` passed. The feature typecheck `tsc --ignoreConfig --noEmit --strict ... accessible-journey.ts` passed after the `export {}` fix. `node --test src/features/accessibility/accessible-journey.browser.test.mjs` in headless Chromium passed 3 of 3 tests, run twice, the second time after the `export {}` change. It covers 320px, 375px and 1280px, reduced motion on and off, overflow and clipping checks, focus, and retry value preservation. Screenshots were written to /state/artifacts on the first run. I did not run `pnpm test:e2e` or `pnpm build`.

1. Run the repository's applicable pnpm type, lint and focused test commands, including the new navigation and interaction regressions.
passed: pnpm test: 17/17 passed. pnpm typecheck passed. Feature tsc strict check passed.

2. In a local headless Chromium run, use keyboard-only input at 320px and 375px widths to exercise sign-in, compact navigation and transfer review with synthetic fixtures. Check tab order, visible focus, menu Escape and focus return, textual errors, first-invalid-field focus, status announcements, retry value preservation and receipt-heading focus.
passed: Headless Chromium node --test accessible-journey.browser.test.mjs: 3/3 passed. It covers keyboard-only sign-in, menu Escape and focus return, textual errors, first-invalid-field focus, retry preservation and receipt heading focus at 320px and 375px.

3. Run focused browser checks with reduced motion enabled and disabled, and check for horizontal overflow and inaccessible or clipped controls at narrow widths.
passed: The same browser test runs with reduced motion on and off and checks horizontal overflow and clipped controls at narrow widths; all passed.

4. Capture local screenshots as task artifacts for narrow-screen sign-in and transfer review, including visible keyboard focus, and for the compact navigation open state. Run any existing visual checks natively in headless Chromium; leave baseline regeneration to maintainers.
passed: Screenshots saved in /state/artifacts: sign-in 320, transfer review 320, navigation open 320. The src/**/*.browser.test.mjs files are excluded from vitest. The playwright e2e suite was not run.

Frontend verification: captured
Screenshots of the sign-in, transfer review and open compact navigation at 320px came from the headless Chromium regression run against the feature page.