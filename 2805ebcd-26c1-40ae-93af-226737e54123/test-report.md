I did not rerun anything this round, since code and environment are unchanged. The retained results from the earlier run on Node v22.24.0 and pnpm 9.14.2 are: 20 mock-contract tests passed, 4 fixture repository tests passed, 3 headless Chromium E2E tests passed at desktop and mobile widths, and typecheck, lint and production build all passed.

1. Run the focused beneficiary and mock-adapter tests through the existing pnpm test scripts, including valid and invalid creation and editing, identifier masking, confirmation cancellation, deactivation, ownership, role isolation, session expiry and reset.
passed: `pnpm test` passed 20 mock-contract tests. They cover create and edit validation, masking, deactivation, ownership, role isolation, session expiry and reset. The 4 fixture repository tests also passed. Log: core-bank-mock-tests.log.

2. Run payment regression tests through the public mock submission and execution interfaces: active beneficiary succeeds; inactive or subsequently deactivated beneficiary cannot cause a new debit; an identical accepted retry returns its original result; a changed payload with the same key conflicts.
passed: The mock-contract tests drive the public submitPayment and executePayment interfaces. An active beneficiary succeeds. Inactive and subsequently deactivated beneficiaries cause no debit or posting. An identical retry returns the original payment, and a changed payload with the same key conflicts.

3. Run the repository’s applicable pnpm type-check, lint and build commands, using the scripts actually present in core-bank/.
passed: `pnpm typecheck`, `pnpm lint` and `pnpm build` all passed on Node v22.24.0 and pnpm 9.14.2. Log: core-bank-validation.log.

4. If the frontend is runnable, exercise the feature in headless Chromium at desktop and mobile widths, check keyboard navigation and first-invalid-field focus, and save screenshots of the list, form and deactivation confirmation as review artifacts.
passed: `pnpm e2e` passed 3 Chromium tests at desktop and mobile widths. They cover keyboard navigation, first-invalid-field focus, retained values, cancelling the confirmation, masking and inactive payment filtering. Screenshots of the list, form and confirmation were saved at both widths.

Frontend verification: captured
The app ran in headless Chromium at desktop and mobile widths. Interaction checks passed, and the screenshots show the beneficiary list, form and deactivation confirmation.