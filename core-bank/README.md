# Core Bank Simulation

A standalone React and TypeScript shell for a fictional banking portal. All activity is simulated. Do not use real credentials or expect real banking or payment connections.

## Requirements

- Node.js `^22.22.2`, `^24.15.0`, or `>=26.0.0` (the supported versions declared by the locked dependencies)
- pnpm 9.14.2 or newer

## Run locally

From this directory:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Vite prints the local URL after the development server starts.

## Checks

```sh
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

`pnpm test:e2e` runs the shell checks in Chromium at desktop and mobile sizes. The UI currently provides a responsive navigation shell and marks unfinished destinations as placeholders.
Playwright stores test output under the project-local `test-results/` directory; set `PLAYWRIGHT_OUTPUT_DIR` to use a different writable location.

## Shared mock contracts

The interfaces in `src/shared/contracts.ts` define future boundaries for authentication/session, accounts and activity, beneficiaries, transfers, operations audit and simulation reset. `Money` in `src/shared/money.ts` represents EUR using safe-integer minor units; use `createMoney` to validate values. Demo sessions carry a customer ID, role and expiry. Payment statuses are `scheduled`, `pending`, `posted`, `failed`, `cancelled` and `reversed`, with timestamped transitions.

These interfaces do not implement adapters, login, fixture data, payments or reset behavior. Future adapters must authorize every request against the session and object owner; use atomic, append-only double-entry postings that sum to zero per currency; reduce available balance for pending outbound payments while changing current balance only on posting; and scope transfer idempotency keys by customer, returning a conflict for a different payload.

Future deterministic fixtures should contain two customers, three masked accounts, at least two beneficiaries and one operations user, with seeded identifiers such as `acct-checking-01`. Reset should restore the same fixtures and clear simulated sessions. Neither fixtures nor reset are implemented by this foundation.
