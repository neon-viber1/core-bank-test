All 4 focused Node tests passed. Strict TypeScript 7.0.2 checks passed for source and tests. The first npm-exec typecheck attempt could not resolve Node types; rerunning with an explicit type root passed. The documented standalone typecheck, whitespace checks, and fixture safety scans passed. No package test script, lint configuration, or CI workflow is present under `core-bank/`.

1. Run the focused repository tests locally with the core-bank/ project's existing pnpm test command if available; otherwise compile and execute the focused TypeScript tests using locally available TypeScript and Node tooling without adding shared package configuration. Record any unavailable tooling rather than claiming a pass.
passed: No `core-bank/` package manifest or pnpm test script exists. Ran `node --experimental-strip-types --test src/mocks/repository/index.test.ts` from `core-bank/` on Node.js 22.23.5; all 4 tests passed.

2. Run the applicable local TypeScript typecheck and lint commands, if configured, and inspect the diff for scope, synthetic-only identifiers, masked account data and absence of external storage.
passed: Strict TypeScript 7.0.2 typecheck passed for the implementation and tests; the documented implementation typecheck also passed. No lint configuration or CI workflow exists in `core-bank/`. Whitespace and scope scans passed; fixture sources contain no external storage, network calls, wall-clock timestamps, or random values.

3. Check that the repository-local setup and reset examples match the implemented exports and that the commit-message and PR-title artifacts exist outside the repository.
passed: `core-bank/README.md` documents the implemented exports, reset behavior, test command, and typecheck command. Verified the commit message and one-line PR title exist outside the repository, along with the PR description.

Frontend verification: not_applicable
Not applicable: this change adds only mock data, tests, and documentation, with no rendered output. The referenced Figma file for sign-in, desktop/mobile account overview, transfer review, and receipt could not be inspected because the design integration returned HTTP 403, “Token expired.” Refresh the Figma access token with File content read permission to inspect those frames.