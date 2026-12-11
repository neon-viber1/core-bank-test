Passed 20 mock-contract tests, 4 fixture repository tests, 3 Chromium E2E tests, typecheck, lint, and production build. Verification used Node.js v22.24.0 and pnpm 9.14.2.

1. Run the focused beneficiary and mock-adapter tests through the existing pnpm test scripts, including valid and invalid creation and editing, identifier masking, confirmation cancellation, deactivation, ownership, role isolation, session expiry and reset.
passed: `pnpm test`: 20 mock-contract tests passed, covering beneficiary creation/edit validation, masking, deactivation, ownership, role/session isolation, reset, and payment cases. The direct fixture suite also passed all 4 tests, including deterministic reset.

2. Run payment regression tests through the public mock submission and execution interfaces: active beneficiary succeeds; inactive or subsequently deactivated beneficiary cannot cause a new debit; an identical accepted retry returns its original result; a changed payload with the same key conflicts.
passed: Mock contract tests passed for active payments, inactive and subsequently deactivated beneficiaries, no debit/postings on rejection, identical accepted retries, and changed-payload conflicts through `submitPayment` and `executePayment`.

3. Run the repository’s applicable pnpm type-check, lint and build commands, using the scripts actually present in core-bank/.
passed: `pnpm typecheck`, `pnpm lint`, and `pnpm build` passed using Node.js v22.24.0 and pnpm 9.14.2.

4. If the frontend is runnable, exercise the feature in headless Chromium at desktop and mobile widths, check keyboard navigation and first-invalid-field focus, and save screenshots of the list, form and deactivation confirmation as review artifacts.
passed: `pnpm e2e`: all 3 headless Chromium tests passed at desktop and mobile widths, covering keyboard navigation, first-invalid-field focus, retained form values, confirmation cancellation, inactive payment filtering, and simulated payment submission. Captured list, form, and confirmation screenshots at both sizes.

Frontend verification: captured
Ran the app in headless Chromium at desktop and mobile viewports; interaction checks passed and screenshots capture the beneficiary list, form, and deactivation confirmation.