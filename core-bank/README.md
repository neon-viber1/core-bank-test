# Core Bank Simulation

This app is a local, synthetic banking simulation. No real accounts or payment services are used.

## Run

From this directory, run `pnpm install`, then `pnpm dev`. The beneficiary screen opens at the local Vite address.

## Mock behavior

The in-memory mock starts with deterministic sample beneficiaries and a demo customer session. Reloading the app resets the data. Calling `CoreBankMock.reset()` restores the same fixture set and invalidates all current sessions. Customer sessions expire after one hour by default.

Simulated beneficiary account identifiers must contain 5–34 letters or numbers after spaces are removed. This is input validation only; identifiers are not checked against a bank. Displayed identifiers are masked to their final four characters. Payments to inactive beneficiaries are rejected, and pending payments are rechecked before execution.

## Checks

- `pnpm test` runs focused mock contract tests.
- `pnpm e2e` runs the browser interaction tests (install the Playwright Chromium browser with `pnpm exec playwright install chromium` first).
- `pnpm typecheck`, `pnpm lint`, and `pnpm build` check the app.
