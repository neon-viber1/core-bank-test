Run with CLAUDECODE and AI_AGENT unset, Node v22.24.0, pnpm 9.14.2. `pnpm test` (Vitest): 6 files, 58 tests passed. `pnpm test:transfers` (node:test): 26 passed, 0 failed. `pnpm typecheck` (tsc -b) passed. `pnpm lint` passed. `pnpm build` passed. `pnpm e2e` (Chromium): 7 passed (3 shell tests plus 4 beneficiary tests covering desktop and mobile, keyboard navigation, first-invalid-field focus, deactivation confirmation and session expiry). Screenshots were written to /state/artifacts/shots. No Figma frames were inspected; this story has no attached design.

1. Run the focused beneficiary and mock-adapter tests through the existing pnpm test scripts, including valid and invalid creation and editing, identifier masking, confirmation cancellation, deactivation, ownership, role isolation, session expiry and reset.
passed: `pnpm test` passed after the merge: 58 tests in 6 files, including tests/coreBankMock.test.ts. It covers beneficiary create/edit validation, masking, deactivation, ownership, role isolation, session expiry and reset.

2. Run payment regression tests through the public mock submission and execution interfaces: active beneficiary succeeds; inactive or subsequently deactivated beneficiary cannot cause a new debit; an identical accepted retry returns its original result; a changed payload with the same key conflicts.
passed: The payment regression tests in tests/coreBankMock.test.ts ran in the same `pnpm test` pass (58 passed). They use the public submitPayment and executePayment methods: active payment succeeds, inactive or later-deactivated beneficiaries cause no debit, identical retries return the original result, and a changed payload with the same key conflicts.

3. Run the repository’s applicable pnpm type-check, lint and build commands, using the scripts actually present in core-bank/.
passed: `pnpm typecheck` (tsc -b), `pnpm lint` and `pnpm build` all exited 0 on Node v22.24.0 and pnpm 9.14.2. The repository has no CI workflow files.

4. If the frontend is runnable, exercise the feature in headless Chromium at desktop and mobile widths, check keyboard navigation and first-invalid-field focus, and save screenshots of the list, form and deactivation confirmation as review artifacts.
passed: `pnpm e2e` ran 7 Chromium tests, all passing. The beneficiary tests cover desktop and mobile widths, keyboard navigation, first-invalid-field focus, retained values, cancel and confirm of deactivation, inactive beneficiaries filtered from payment selection, and session expiry. Screenshots of the list, form and deactivation confirmation at both widths are in /state/artifacts/shots.

Frontend verification: captured
The app ran under Vite in headless Chromium at desktop and mobile widths. Screenshots of the beneficiary list, form and deactivation confirmation were captured, and the keyboard and focus checks passed.