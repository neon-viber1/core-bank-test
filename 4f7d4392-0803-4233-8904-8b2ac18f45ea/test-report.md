`pnpm typecheck` and `pnpm lint` passed. `pnpm test` passed: 19 files, 219 tests. The headless Chromium node:test browser suite passed 3 of 3: keyboard journey at 320px, 375px with reduced motion, and wide screen. It covers the insufficient-funds and decimal-amount rejections, and saved the three screenshots.

1. Run the repository's applicable pnpm type, lint and focused test commands, including the new navigation and interaction regressions.
passed: `pnpm typecheck`, `pnpm lint` and `pnpm test` all passed (219 tests, 19 files).

2. In a local headless Chromium run, use keyboard-only input at 320px and 375px widths to exercise sign-in, compact navigation and transfer review with synthetic fixtures. Check tab order, visible focus, menu Escape and focus return, textual errors, first-invalid-field focus, status announcements, retry value preservation and receipt-heading focus.
passed: `node --test accessible-journey.browser.test.mjs` passed at 320px and 375px: keyboard sign-in, compact menu with Escape and focus return, textual errors, first-invalid-field focus, status announcements, amount rejections (2500, 1.005, 2499.51), and receipt-heading focus.

3. Run focused browser checks with reduced motion enabled and disabled, and check for horizontal overflow and inaccessible or clipped controls at narrow widths.
passed: The 375px test runs with reduced motion and the 320px test without it; both include overflow and clipping assertions and passed.

4. Capture local screenshots as task artifacts for narrow-screen sign-in and transfer review, including visible keyboard focus, and for the compact navigation open state. Run any existing visual checks natively in headless Chromium; leave baseline regeneration to maintainers.
passed: Screenshots saved in /state/artifacts: sign-in 320, navigation open 320, transfer review 320. No separate existing visual checks were found.

Frontend verification: captured
The real feature page was served and driven in headless Chromium at narrow widths, and screenshots of sign-in, the open compact menu and transfer review were captured.