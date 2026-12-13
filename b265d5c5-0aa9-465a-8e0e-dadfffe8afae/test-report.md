`node core-bank/tests/check-docs.mjs` passed (6 sections, 67 content requirements, 2 local links). No conflict markers remain and `git diff --check` is clean. I did not run the app, Vitest or Playwright. Figma frames were not inspected, as the earlier clarification allows.

1. Inspect the current core-bank/ tree, package scripts, fixtures and reset implementation; compare every documented command, path and availability claim against those files.
passed: Inspected core-bank/: package.json scripts, vite.config.ts test include/exclude, src/features (account-overview, auth, beneficiaries, transfers), src/mocks, tests/e2e. Updated the documented scripts, paths and ownership to match them.

2. Run the focused documentation checks locally, including required sections and resolution of local relative links; run any existing applicable Markdown or documentation checks.
passed: `node core-bank/tests/check-docs.mjs` passed: 6 sections, 67 content requirements, 2 local links resolved. No other Markdown checker exists.

3. Where the app and relevant controls exist, run the documented setup and walkthrough locally using synthetic data, including a €25.00 transfer, repeat submission and reset; record observed outcomes and label unavailable steps in the documentation.
not_applicable: I did not run the app or the €25.00 walkthrough in this conflict-resolution round. The docs label each step as available or target, and the walkthrough was not re-run.

4. Review the screenshot checklist against the five named views and inspect any runnable views locally for synthetic data, Simulation labeling and desktop/mobile preconditions.
passed: The checklist still names all five views and checks Simulation label, synthetic/masked data, text status, focus and mobile layout. I did not render any views in this round.

5. Review the final diff for scope, broken local links, unsupported claims and accidental real credentials or data.
passed: The README conflicts are resolved, `git diff --check` is clean, and the local links resolve. The docs contain only synthetic data and no credentials. The only demo values are the documented synthetic demo login and code.

Frontend verification: not_applicable
Documentation-only conflict resolution; no rendered output changed.