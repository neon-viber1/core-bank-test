With CLAUDECODE and AI_AGENT unset: pnpm typecheck passed (after pnpm install --frozen-lockfile). pnpm lint failed with 11 errors in the accessibility browser test, all from my own earlier code; I fixed them and it now passes. pnpm test: 219 passed. The accessibility Chromium test (node --test src/features/accessibility/accessible-journey.browser.test.mjs) passed 3 of 3, covering 320px and 375px keyboard-only runs, 1280px wide navigation, reduced motion on and off, overflow and clipping checks. Node and Chromium versions were not recorded. I did not check what CI runs.

1. Run the repository's applicable pnpm type, lint and focused test commands, including the new navigation and interaction regressions.
passed: pnpm typecheck passed. pnpm lint passed after fixing the browser test's lint errors. pnpm test: 219 passed. The accessibility browser regression passed 3/3.

2. In a local headless Chromium run, use keyboard-only input at 320px and 375px widths to exercise sign-in, compact navigation and transfer review with synthetic fixtures. Check tab order, visible focus, menu Escape and focus return, textual errors, first-invalid-field focus, status announcements, retry value preservation and receipt-heading focus.
passed: The accessible-journey.browser.test.mjs run in headless Chromium passed 3/3. It exercises keyboard-only sign-in, compact menu with Escape and focus return, validation errors and first-invalid focus, transfer review, retry value preservation and receipt focus at 320px and 375px.

3. Run focused browser checks with reduced motion enabled and disabled, and check for horizontal overflow and inaccessible or clipped controls at narrow widths.
passed: The same Chromium test runs with reduced motion on and off and checks horizontal overflow and clipped controls; it passed 3/3 after the merge.

4. Capture local screenshots as task artifacts for narrow-screen sign-in and transfer review, including visible keyboard focus, and for the compact navigation open state. Run any existing visual checks natively in headless Chromium; leave baseline regeneration to maintainers.
passed: Re-ran with CORE_BANK_ARTIFACT_DIR=/state/artifacts and saved the 320px sign-in, transfer-review and open-navigation screenshots. No separate visual-baseline check exists in the repo.

Frontend verification: captured
Headless Chromium screenshots of the real standalone accessible journey at 320px show sign-in, transfer review with visible focus, and the open compact menu.