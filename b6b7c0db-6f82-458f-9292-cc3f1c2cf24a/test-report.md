All required checks passed. Used Node.js 22.24.0, TypeScript 5.9.3 and Chromium 156.0.8078.149. Visual comparison with the Figma frames could not be made because the design connector returned a 429 rate-limit response; this was not a required check and is documented in the PR report. No pnpm scripts, lint configuration or CI workflows are present in this repository snapshot. See `/state/artifacts/core-bank-checks.txt` for command output and `/state/artifacts/pull-request.md` for the full report.

1. Run the repository's applicable pnpm type, lint and focused test commands, including the new navigation and interaction regressions.
passed: Passed: `env -u CLAUDECODE -u AI_AGENT node --experimental-strip-types --test src/mocks/repository/index.test.ts` (4 tests); strict `tsc --noEmit` checks passed for the mock repository and accessible feature. The repository has no pnpm scripts, lint configuration or CI workflows to run.

2. In a local headless Chromium run, use keyboard-only input at 320px and 375px widths to exercise sign-in, compact navigation and transfer review with synthetic fixtures. Check tab order, visible focus, menu Escape and focus return, textual errors, first-invalid-field focus, status announcements, retry value preservation and receipt-heading focus.
passed: Passed: `env -u CLAUDECODE -u AI_AGENT CORE_BANK_ARTIFACT_DIR=/state/artifacts node --test src/features/accessibility/accessible-journey.browser.test.mjs` ran keyboard-only Chromium journeys at 320px, 375px and 1280px. Verified focus order and visibility, menu Escape and focus return, textual validation/status feedback, retry value preservation and receipt-heading focus.

3. Run focused browser checks with reduced motion enabled and disabled, and check for horizontal overflow and inaccessible or clipped controls at narrow widths.
passed: Passed in the same Chromium journeys at 320px and 375px with reduced motion enabled and disabled; checks covered horizontal overflow and clipped controls.

4. Capture local screenshots as task artifacts for narrow-screen sign-in and transfer review, including visible keyboard focus, and for the compact navigation open state. Run any existing visual checks natively in headless Chromium; leave baseline regeneration to maintainers.
passed: Passed: captured 320px sign-in, open-menu and transfer-review screenshots with keyboard focus. Chromium version 156.0.8078.149; `git diff --check` passed.

Frontend verification: captured
Captured narrow-screen sign-in and transfer review with visible keyboard focus, plus the compact navigation open state. The preview is independently runnable because this repository has no foundation app shell or feature integration point.