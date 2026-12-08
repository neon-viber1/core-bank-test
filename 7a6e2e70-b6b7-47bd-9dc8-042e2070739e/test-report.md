The four focused tests passed on Node.js 22.6.0 and previously on Node.js 22.23.5. The documented typecheck passed on TypeScript 5.4.5; the earlier strict TypeScript 7.0.2 check for source and tests remains valid. `git diff --check` passed. No lint configuration or CI workflow exists under `core-bank/`.

1. Run the focused repository tests locally with the core-bank/ project's existing pnpm test command if available; otherwise compile and execute the focused TypeScript tests using locally available TypeScript and Node tooling without adding shared package configuration. Record any unavailable tooling rather than claiming a pass.
passed: Ran the documented test command on Node.js 22.6.0, the corrected minimum: all 4 tests passed. Also retained the earlier Node.js 22.23.5 run, which passed all 4 tests. Node.js 22.6.0 emitted experimental type-stripping and module-detection warnings.

2. Run the applicable local TypeScript typecheck and lint commands, if configured, and inspect the diff for scope, synthetic-only identifiers, masked account data and absence of external storage.
passed: Ran the documented standalone typecheck on TypeScript 5.4.5, the corrected minimum; it passed. The previously completed strict TypeScript 7.0.2 checks for source and tests remain applicable because no source changed. `git diff --check` passed; no lint configuration or CI workflow exists under `core-bank/`.

3. Check that the repository-local setup and reset examples match the implemented exports and that the commit-message and PR-title artifacts exist outside the repository.
passed: Confirmed `core-bank/README.md` now specifies Node.js 22.6+ for the test command and TypeScript 5.4+ for `--module preserve`. Verified the updated commit message, unchanged one-line PR title, and updated PR description exist outside the repository.

Frontend verification: not_applicable
Not applicable: this is a README-only correction with no rendered output. The referenced Figma file’s sign-in, desktop and mobile account overview, transfer review, and transfer receipt frames remain unavailable because the design integration returned HTTP 403, “Token expired.” Refresh the Figma access token with File content read permission to inspect them.