# Core Bank demo runbook

This folder contains a deterministic in-memory mock repository, not a runnable banking portal. The repository-level [project note](../README.md) describes the simulation. There is no app shell, package manifest, authentication flow, transfer UI, or operations view in this checkout, so journey steps below are coverage targets unless explicitly described as supported by the fixture repository.

## Setup and reset

- **Prerequisites:** Node.js 22.6 or newer for the built-in test runner and TypeScript stripping. TypeScript 5.4 or newer is only needed for the optional typecheck. There is no application dependency set or package manager command.
- **Run the documentation check** from the repository root: `node core-bank/tests/check-docs.mjs`.
- **Run mock repository tests** from `core-bank/`: `node --experimental-strip-types --test src/mocks/repository/index.test.ts`.
- **Typecheck the repository module** from `core-bank/` when TypeScript is installed: `tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts`.
- **Run the app:** unavailable. There is no app entry point, `package.json`, or pnpm lockfile, so no install or start command is defined.

The current fixture repository at `src/mocks/repository/index.ts` provides `getStore()`, `resetStore()`, `createRepository()`, and `createFreshStore()`. Its deterministic fixtures contain two customers, three masked customer accounts, two beneficiaries (meeting the target of at least two), one operations user, opening ledger entries, and no sessions. `resetStore()` replaces the nested fixture graph and clears sessions; callers must reacquire the store after reset. These are mock data helpers, not an authorization boundary.

```ts
import { getStore, resetStore } from './src/mocks/repository/index.ts';

const storeBeforeReset = getStore();
resetStore();
const freshStore = getStore();
```

## Demo walkthrough (target, not currently runnable)

When the app journeys are implemented, use synthetic data and follow this path:

1. Sign in with the displayed demo account and simulated one-time code.
2. Inspect checking and savings, current and available balances, and recent activity; filter the activity list.
3. Create a beneficiary and review its masked details.
4. Prepare a **€25.00** transfer. Review the source, beneficiary, amount, fee, delivery estimate, and reference before confirmation.
5. Submit once and inspect the receipt and text status. Retry the same payload as the same customer with the same idempotency key; the target behavior is the original reference is returned and only one debit is recorded.
6. Call `resetStore()` and reacquire the store. The fixture tests verify that the original fixture state is restored and simulated sessions are cleared.

Only fixture inspection and reset are available here. Sign-in, activity filtering, beneficiary creation, transfer submission, payment receipts, and duplicate-submission behavior are not implemented; no demo code or observed transfer result is available.

## Failure and access coverage (targets, not currently runnable)

| Scenario | Target check | Availability here |
| --- | --- | --- |
| Invalid or expired one-time code | Reject sign-in, distinguish expiry, and enforce the resend cooldown. | No authentication flow or code controls. |
| Insufficient funds | Reject without overdraft or partial posting. | No transfer submission or balance mutation. |
| Deterministic simulated rail timeout | Show a recoverable failure and retry without a duplicate debit. | No payment rail simulation or transfer flow. |
| Cancellation | Show a cancelled status and timestamped transition where applicable. | No payment status transitions. |
| Operations audit | Operations role can search a read-only audit trail; customers cannot access operations routes. | One operations fixture exists, but no audit view or route authorization exists. |
| Session expiry / role isolation | Expired sessions lose protected access; requests are authorized for their session and object owner. | Reset clears the fixture session list; session enforcement is not implemented. |
| Reset | Restore identical fixtures and clear simulated sessions. | Implemented and covered by `src/mocks/repository/index.test.ts`. |

## Screenshot checklist

Capture these five views when the app is available:

- [ ] Sign-in.
- [ ] Desktop account overview.
- [ ] Mobile account overview.
- [ ] Transfer review.
- [ ] Transfer receipt.

For each view, check the visible **Simulation** label, synthetic data and masked account details. Check status in text as well as color, visible keyboard focus, and usable mobile layout. On validation errors, check focus moves to the first invalid field; on success, check focus moves to the receipt heading. Also capture available failure and operations-audit states. This is a checklist only; this checkout has no rendered views to capture. No navigation is implemented: the runbook's left rail is a design reference, while the December 7, 2026 discussion calls for a top-menu navbar.

## Ownership and boundaries

The existing mock repository and its colocated tests are under `src/mocks/repository/`. The broader workstream boundaries assign mock adapters to `src/mocks/`, feature modules and their colocated tests to `src/features/`, and the app shell and shared package files to the foundation workstream. There are no feature modules or app shell in this checkout; those paths describe intended ownership, not existing implementation.

All data and behavior are simulated; use synthetic data only. There are no live banking APIs, identity provider, card networks, payment rails, real credentials, or real transactions. The mock currently seeds EUR amounts using integer minor units, and its opening ledger postings balance to zero per currency. The wider contract targets safe-integer EUR money, session- and owner-scoped authorization, atomic append-only double-entry postings, pending outbound payments reducing available balance before current balance changes on posting, and transfer submission keyed by customer plus idempotency key (same-payload retry returns the original payment; different-payload reuse conflicts). Suggested statuses are scheduled, pending, posted, failed, cancelled, and reversed. These wider invariants and payment behaviors are contract targets, not implemented or verified by this fixture repository.

## References

- [Product requirements](https://high-table.atlassian.net/wiki/spaces/SD/pages/1867777/Core+Bank+Simulation+Product+Requirements)
- [Mock contracts and runbook](https://high-table.atlassian.net/wiki/spaces/SD/pages/1835010/Core+Bank+Simulation+Mock+Contracts+and+Runbook)
