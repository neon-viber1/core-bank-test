# Core Bank demo runbook

This folder documents the fictional Core Bank simulation. The current checkout contains only the repository-level [project note](../README.md); it has no app, package manifest, source modules, fixtures, reset control, or runnable journeys. The steps below are therefore **acceptance targets, not a runnable demo**. Do not infer a command or control that is not present.

## Setup and reset

- **Prerequisites:** none for this documentation check beyond Node.js. There is no application dependency set to install.
- **Run the documentation check:** `node core-bank/tests/check-docs.mjs` from the repository root.
- **Run the app:** unavailable in this checkout. No `package.json`, pnpm lockfile, or app entry point exists, so there is no verified install or start command.
- **Reset fixtures/sessions:** unavailable. No fixture store or reset entry point exists. Once implemented, reset should restore the same seeded synthetic state and clear simulated sessions. The target fixture set is two customers, three masked accounts, at least two beneficiaries, and one operations user; seeded identifiers (for example, `acct-checking-01`) must not be real identifiers.

## Demo walkthrough (target, not currently runnable)

When the app and deterministic fixtures exist:

1. Sign in using the displayed synthetic demo account and simulated one-time code.
2. Inspect checking and savings, current and available balances, and recent activity; filter the activity list.
3. Create a beneficiary and review its masked details.
4. Prepare a **€25.00** transfer. Review source, beneficiary, amount, fee, delivery estimate, and reference before confirmation.
5. Submit once and inspect the receipt and text status. Retry the same payload as the same customer with the same idempotency key; confirm the original reference is returned and there is only one debit.
6. Reset after the walkthrough. Verify the seeded fixture state is restored and simulated sessions are cleared.

Every step above is unavailable until an app, fixture store, and controls are added. No balances, demo credentials, codes, or observed transfer results are supplied by this checkout.

## Failure and access coverage (targets, not currently runnable)

| Scenario | Expected check once implemented |
| --- | --- |
| Invalid or expired one-time code | Reject sign-in, distinguish expiry, and enforce the specified resend cooldown. |
| Insufficient funds | Reject without overdraft or partial posting. |
| Deterministic simulated rail timeout | Show a recoverable failure; retry safely without a duplicate debit. |
| Cancellation | Show a cancelled status and a timestamped transition where cancellation applies. |
| Operations audit | Operations demo role can search a read-only audit trail; customer role cannot enter operations routes. |
| Session expiry / role isolation | Expired sessions lose protected access; each request is authorized for its session and object owner. |
| Reset | Restore identical fixtures and clear simulated sessions. |

No controls, recovery steps, or observed outcomes for these scenarios exist in this checkout.

## Screenshot checklist

Capture these five handoff views when they are implemented:

- [ ] Sign-in.
- [ ] Desktop account overview.
- [ ] Mobile account overview.
- [ ] Transfer review.
- [ ] Transfer receipt.

For each view, check a visible **Simulation** label and synthetic/masked data. Check status in text as well as color, visible keyboard focus, and usable mobile layout; on validation errors, focus the first invalid field, and on success, move focus to the receipt heading. Also capture available failure and operations-audit states. These are checklist requirements, not screenshots of existing UI.

There is no implemented navigation to describe. The runbook's wide-screen left rail is a design reference; a Slack discussion note on December 7, 2026 says to replace the sidebar with a top-menu navbar. The website is absent, and the linked Figma wireframes were unavailable during this documentation pass, so frame-specific navigation and layout remain unverified; neither navigation is described as implemented.

## Ownership and boundaries

The runbook assigns the app shell and shared package files to the foundation workstream. Feature work belongs under `src/features/`, mock adapters under `src/mocks/`, with tests colocated with their feature. None of those paths exist here; these are intended ownership boundaries, not claims about current files.

All data and behavior are simulated. Use synthetic data only: there are no live banking APIs, identity provider, card networks, payment rails, real credentials, or real transactions. The shared contract targets EUR money in safe integer minor units; session- and owner-scoped authorization; atomic, append-only double-entry postings with zero sum per currency; pending outbound payments reducing available balance before current balance changes on posting; and submission keyed by customer plus idempotency key (same-payload retry returns the original payment, different-payload reuse conflicts). Suggested statuses are scheduled, pending, posted, failed, cancelled, and reversed. **These are contract targets; this checkout has no implementation to verify them against.**

## References

- [Product requirements](https://high-table.atlassian.net/wiki/spaces/SD/pages/1867777/Core+Bank+Simulation+Product+Requirements)
- [Mock contracts and runbook](https://high-table.atlassian.net/wiki/spaces/SD/pages/1835010/Core+Bank+Simulation+Mock+Contracts+and+Runbook)
