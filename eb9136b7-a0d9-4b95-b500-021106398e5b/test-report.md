Final verification passed: clean-copy frozen-lockfile install, 10 unit tests, strict type-check, production build, development-server HTTP 200 smoke check, and two headless Chromium desktop/mobile tests. Runtime versions: Node.js 22.23.5, pnpm 9.14.2. No CI workflow files were present in the repository; the build runs strict TypeScript project compilation before Vite production bundling. Verification logs and screenshots are included in artifacts. No commit or pull request was created; suggested handoff text is included as external artifacts. The Figma access limitation is documented in the summary and PR description.

1. From a clean local checkout or isolated copy, run the documented pnpm install with the committed lockfile, pnpm test and pnpm build; start pnpm dev and check that the app loads locally.
passed: In a fresh isolated copy, Node.js 22.23.5 and pnpm 9.14.2 completed a frozen-lockfile install; `pnpm test` passed 10 tests, `pnpm build` passed, and `pnpm dev` returned HTTP 200 with the app root.

2. Run focused tests for the Simulation banner, keyboard-operable navigation and placeholders, plus money construction with safe integers, fractional values and values outside the safe-integer range; type-check representative implementations against the interfaces.
passed: `pnpm test` covers the Simulation label, keyboard navigation, placeholders, shared adapter implementations, EUR safe-integer boundaries, fractions, and unsafe values. `pnpm typecheck` and the strict TypeScript compilation in `pnpm build` passed.

3. Run the app in headless Chromium at desktop and mobile widths; check navigation, visible focus, single-column mobile layout and absence of horizontal overflow, and save desktop and mobile screenshots as review artifacts.
passed: `pnpm test:e2e` passed both Chromium tests at desktop 1440×1000 and mobile 390×844, checking navigation, focus visibility, placeholder behavior, stacked mobile cards, and no horizontal overflow. Desktop, focus, and mobile screenshots are attached.

4. Inspect the working-tree diff and untracked files to confirm all repository changes are confined to core-bank/ and that generated output and external task artifacts are not included.
passed: Working-tree audit found changes only under `core-bank/`; generated `node_modules/` and `dist/` are ignored. The temporary pnpm cache created outside the requested scope was moved out of the repository.

Frontend verification: captured
Ran the app in headless Chromium at desktop and mobile sizes and captured screenshots showing the Simulation banner, navigation, keyboard focus, placeholder destination, and responsive layout.