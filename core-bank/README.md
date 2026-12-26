# Core Bank Simulation

A standalone React and TypeScript shell for a fictional banking portal, plus a deterministic in-memory mock repository, a simulated transfer journey and a synthetic Playwright walkthrough. All activity is simulated. Do not use real credentials or expect real banking or payment connections. The repository-level [project note](../README.md) describes the simulation.

Not every journey is wired into the app shell yet. Each step below is labeled **available** (code and tests exist) or **target** (a requirement not yet implemented in the portal shell).

## Setup and reset

- **Prerequisites:** Node.js `^22.22.2`, `^24.15.0` or `>=26.0.0`, and pnpm 9.14.2 or newer.
- **Run the portal shell** from `core-bank/`: `pnpm install --frozen-lockfile`, then `pnpm dev` (Vite prints the local URL). The shell shows a top-menu navbar, the **Simulation** banner, the Spending page, the [four demo pages](#demo-pages) and placeholders for the other sections, with a link to the beneficiary page. The full sign-in journey, accounts and transfers are not mounted in it; they are standalone pages or components (see below).
- **Checks:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (Vitest, including the transfer tests), `pnpm exec playwright install chromium` then `pnpm test:e2e` (shell, sign-in and beneficiary checks in Chromium at desktop and mobile sizes), and `pnpm build`. Playwright output goes to `test-results/`; set `PLAYWRIGHT_OUTPUT_DIR` to change it and `SCREENSHOT_DIR` for the beneficiary screenshots.
- **Documentation check** from the repository root: `node core-bank/tests/check-docs.mjs`.
- **Mock repository and payment tests** (Vitest) from `core-bank/`: `pnpm exec vitest run src/mocks/repository src/mocks/payments` (the payment tests include `limits.test.ts` for transfer limits). **Transfer tests** run with Vitest (`pnpm test:transfers`); the browser-based `transfer-page.test.ts` needs Chromium and is excluded from `pnpm test`, so run it with `pnpm test:transfer-page`. The Vitest configuration excludes the Playwright specs in `e2e` and `tests/e2e`.
- **Synthetic end-to-end harness:** a self-contained demo with its own mock server, described in [tests/e2e/README.md](tests/e2e/README.md). From `core-bank/`: `pnpm --dir tests/e2e install`, `pnpm --dir tests/e2e exec playwright install chromium`, `pnpm --dir tests/e2e build`, `pnpm --dir tests/e2e test`. To open it manually, run `pnpm --dir tests/e2e start` and visit `http://127.0.0.1:4173`.

### Fixture reset

`src/mocks/repository/index.ts` provides `getStore()`, `resetStore()`, `createRepository()` and `createFreshStore()`. Its deterministic fixtures contain two customers (including Ray Penber), three masked customer accounts, two beneficiaries, one operations user, seeded identifiers such as `acct-checking-01`, opening ledger entries, and no sessions. `resetStore()` replaces the nested fixture graph and clears sessions; callers must reacquire the store afterward. The store is a fixture helper, not an authorization boundary.

The repository also exports shared `post()`, `reserve()`, `release()`, `getReservations()` and `reverse()` ledger operations for the default store; `createRepository()` returns an independent store with the same operations.

## Demo pages

The top navigation has **Savings goals** (`#savings-goals`), **Subscriptions** (`#subscriptions`), **Card controls** (`#card-controls`) and **Monthly statement** (`#monthly-statement`). Run `pnpm dev`, open one of them or **Spending** and choose **Sign in as Ray Penber (demo)** or **Sign in as Mara Venn (demo)**. One session covers all four pages (and Spending then shows the same customer). It is kept in memory, so a tab reload signs you out. Signed-out, expired, reset and operations sessions are denied, and each customer sees and changes only their own data. Money is EUR in safe-integer minor units, and dates follow the UTC simulation clock (15 January 2026).

- **Savings goals:** create a goal (name, target amount, a date after today) and record amounts saved towards it. Recording moves no money. Ray has two example goals; Mara has none. Goals cannot be edited or deleted.
- **Subscriptions:** detected from the customer's outgoing payments: the same payee and amount in at least three consecutive months, about a month apart (within 5 days). A series more than 7 days overdue is treated as ended. The next date is one month after the latest payment (or that month's last day). Sources are the spending purchases, the ledger, and extra synthetic recurring payments in `src/mocks/subscriptions/data.ts`; those extras do not appear on the Spending page.
- **Card controls:** freeze or unfreeze a masked simulated card, set or remove a monthly limit and turn online purchases on or off. The settings are saved and shown but **not enforced** on transfers or payments.
- **Monthly statement:** choose one of the last 12 months (and an account) for money in, money out, the closing balance and a CSV download, built on the [statements feature](#statements-feature). Search transaction descriptions or sort by date, description or amount in either direction. The figures and full CSV cover the selected account and month. The page reads the ledger only, so the fixtures show entries in January 2026 alone; Spending purchases are not part of it. The default repository stamps new ledger postings with the real clock, so postings made through it fall outside the selectable months.

Goals and card settings are kept in `sessionStorage` (they survive a reload) and return to their starting state on **Reset demo**. Shared code is in `src/features/demo-pages/` and `src/mocks/demo-pages/`. Tests are next to each feature and mock, with browser tests in `e2e/` (desktop and 360px, plus a check of the production build).

## Spending view

The **Spending** link in the portal's top navigation (`#spending`) opens a customer-only view of simulated purchases across all of the signed-in customer's accounts. It uses the [demo pages](#demo-pages) session if there is one; otherwise it signs in the synthetic demo customer Ray Penber (code `246810`); if that session is revoked or expires (for example after **Reset demo**) it offers a sign-in button.

- **What counts:** outgoing EUR purchases with status posted or pending (pending ones are labelled). Incoming money, transfers between the customer's own accounts, beneficiary transfers, and failed, cancelled, reversed or scheduled items are excluded, as are non-EUR or non-safe-integer amounts. Money is EUR in safe-integer minor units.
- **Categories:** Groceries, Dining, Transport, Shopping, Bills & utilities, Entertainment, Health and Other.
- **Categorization is rule-based:** simple case-insensitive, whole-word regular expressions applied to the purchase description only (`src/mocks/spending/categorize.ts`). When several rules match, the first rule in the list wins, so results are deterministic; unmatched descriptions are Other. There is no AI or machine-learning model, no network call and no purchase data leaves the app. Manual recategorization and custom rules are not supported.
- **Periods (UTC calendar days, relative to the simulation clock):** This month (default), Last month, Last 3 months (current month and the two before), Last 12 months (current month and the eleven before) and a custom From/To range with both days included. Periods that include the current month end today. A custom range with a missing date or an end before the start shows a validation message and no totals.
- **Filter and charts:** the category filter narrows the list, the total and the over-time chart; the by-category chart always shows every category for the period (amount and share) and marks the selected one. Both charts are drawn locally and provide their values as text for screen readers. Empty periods show an explanation; load failures show an error with **Try again**.
- **Budgets:** set, update or remove one EUR budget per customer and UTC calendar month or year. Choose **Monthly** or **Yearly**, then drag the **Budget period** slider, use its arrow keys, or step with the previous and next buttons. The buttons can also move beyond the dates shown on the slider. The comparison covers eligible purchases across all categories, through the current simulation day. Budgets start empty, survive a tab reload and are cleared by **Reset demo**. Sign in as a demo customer to manage budgets. After a reload, choose the same demo customer to see their budgets.
- **Purchase list:** search descriptions or sort by date, description or amount in either direction within the selected period and category. Search is case-insensitive. These controls affect the purchase list alone.
- **Data:** purchases are synthetic fixtures in `src/mocks/spending/data.ts` (fictional merchants, November 2025 to January 2026 for each demo customer, every category including Other). They are kept apart from the ledger, so balances and zero-sum postings are unchanged. Customers can only read purchases on their own accounts; signed-out, expired, revoked, reset and operations sessions are denied. Reset restores the same purchase data.
- **Tests:** `src/mocks/spending/*.test.ts`, `src/mocks/budgets/index.test.ts` and `src/features/spending/SpendingView.test.tsx` (`pnpm test`). Browser coverage is in `e2e/spending.spec.ts` and `e2e/budgets-discovery.spec.ts` (`pnpm test:e2e`).

## Demo controls (development only)

The **Simulation** label is always visible. When the app runs under `pnpm dev` (the Vite development server), a **Demo controls** section appears below the shell. It offers Normal, Empty data, Slow requests, Mock rail timeout and Mock rail failure, one active at a time; choose Normal to return to regular fixture reads. Empty data hides collection results without deleting fixtures or bypassing session and ownership checks.

**Reset demo** restores the deterministic fixture set, clears all simulated sessions, returns the scenario to Normal and cancels in-flight mock requests so stale work cannot update the reset simulation. Sign in again afterwards to create a fresh simulated session. Reset requires the development server: `pnpm build` and `pnpm preview` omit the controls and their scenario-changing entry points, and the build fails if they leak into the production bundle.

## Checks

```sh
pnpm test
pnpm typecheck
pnpm lint
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

`pnpm test:e2e` runs the shell checks in Chromium at desktop and mobile sizes. Playwright stores test output under the project-local `test-results/` directory; set `PLAYWRIGHT_OUTPUT_DIR` to use a different writable location.

`createRepository()` returns an independent store with the same operations. Authenticate the synthetic customers with `repository.authenticate(customerId, oneTimeCode)` (`246810` for Ray, `135790` for Mara) and revoke a session with `repository.revokeSession(session)`; reset revokes every issued session. Store snapshots redact payment records. Independent repositories (and `getRepository()` for the default one) keep a deterministic UTC clock starting at `2026-01-15T10:00:00.000Z`; the test-only `advanceTime(milliseconds)` exists only on `createRepository()` instances, and reset restores the clock. Ledger timestamps come from this clock.

## Activity feature

The activity feature uses the resettable mock repository. The foundation shell does not register feature routes yet, so the feature runs in a standalone local harness. Build and start it:

```sh
pnpm install --frozen-lockfile
pnpm build:activity
pnpm serve:activity
```

Open `http://127.0.0.1:4174/activity` (set `PORT` to change the port). Start a clearly labeled demo customer session to view the activity list. The session lasts 15 minutes and is authorized again for each list or receipt request. The feature's fixture tests use isolated synthetic records and do not change the shared repository fixtures.

Run the feature checks with `pnpm typecheck`, `pnpm test` and `pnpm test:e2e`. The activity harness build output goes to `dist-activity/`.

`pnpm test:e2e` runs the shell and activity checks in Chromium at desktop and mobile sizes.

The activity and receipt pages reuse the portal shell's top navigation (brand, primary links with Activity as the current page, profile chip and Simulation banner), following the December 7, 2026 team decision to replace the sidebar with a top navbar. Remaining deviations: the frames' sidebar is replaced by the top navbar; rows add a date and masked account line and a plain-language status explanation; the receipt shows the fixture's transaction ID, account, date and description instead of the transfer receipt's From/To/Reference fields; the filter form and pagination are not in the frames.

Design check: the live Figma comparison was waived on 2026-12-13 by the project administrator, because the Figma API was rate limited. The layout was compared by hand against exported frames 02 Account overview, 04 Transfer receipt and 05 Mobile overview. The PNG files under e2e/activity.spec.ts-snapshots/ are regression baselines taken from this implementation, not design references. Follow-up: compare against the live Figma file once access returns.

## Accessible mobile journey

The story-owned preview in `src/features/accessibility/` demonstrates keyboard-operable navigation, simulated sign-in, transfer review, recoverable retry and receipt focus. This repository snapshot does not include the foundation-owned application shell, so the feature remains a standalone page rather than an integrated portal route. All behavior and data in the preview are local simulations.

Run its headless Chromium regression from this folder with Node.js 22.6 or newer, TypeScript 5.4 or newer, and Chromium available as `chromium` (or set `CHROMIUM_BIN`):

```sh
node --test src/features/accessibility/accessible-journey.browser.test.mjs
```

The browser test checks keyboard-only sign-in, compact navigation, validation focus, transfer review, recoverable retry and receipt focus at 320px and 375px, plus the wide-screen navigation at 1280px. It exercises reduced motion both disabled and enabled, and checks focus visibility, horizontal overflow, clipped controls and customer-scoped beneficiary visibility. To save its narrow-screen screenshots to a chosen directory, set `CORE_BANK_ARTIFACT_DIR` before running it.

Typecheck the accessible feature with:

```sh
tsc --noEmit --strict --target ES2022 --module ES2022 --moduleResolution bundler --lib ES2022,DOM,DOM.Iterable src/features/accessibility/accessible-journey.ts
```

## Fixture reset example

Reacquire the store after a reset:

```ts
import { getStore, post, reserve, resetStore } from './src/mocks/repository/index.ts';

const store = getStore();
const hold = reserve('acct-checking-01', { minor: 2_500, currency: 'EUR' });
post([
  { accountId: 'acct-checking-01', amount: { minor: -2_500, currency: 'EUR' } },
  { accountId: 'acct-checking-02', amount: { minor: 2_500, currency: 'EUR' } },
], { consumeReservationId: hold.id });
resetStore();
const freshStore = getStore();
```

### Ledger

Account balances returned by `getStore()` are detached snapshots; ledger methods are the
only way to change balances in a repository instance. Replacing customers, beneficiaries,
operations users or sessions on a store view updates the backing repository. Posting legs
use EUR safe-integer minor units and must sum to zero. Reservations reduce available balance
without changing current balance; a posting can consume a matching reservation. Reversals
append opposite legs linked with `reversalOfPostingGroupId`. Failed operations leave
history, balances and reservations unchanged. Ledger history entries and stored history
arrays are immutable; methods return defensive record snapshots. `reset()` and `resetStore()` restore the
deterministic synthetic fixture and clear reservations.

Generated posting and reservation IDs are not reused after reset, so stale operation
references cannot target new records. Seeded opening-entry IDs also rotate on reset to
prevent stale reversal requests from matching restored opening postings. The fixture data
and opening balances remain the same.

This repository is a fixture store, not an authorization boundary. Callers must authorize
the session and account owner and enforce payment workflow rules before invoking ledger
mutations or exposing records.

`src/auth/authorization.ts` provides the shared simulated-session contract for protected mock request boundaries: it returns `401 unauthenticated` for absent, malformed, signed-out, reset, or expired sessions and `403 access_denied` for role or ownership failures. Resource helpers compare the session with the owner on the stored resource and filter collections by stored owner. Resolve the current session from the session source on every request. No portal route uses the helpers yet, so they are ready for feature integrations but are not wired to a UI route.

The contract is applied at the account overview adapter and the transfer adapter. `guardRoute` is unchanged: deep-link role and expiry checks come from the demo auth adapter's `authorize`; a missing ID and another customer's ID return the same `403`. Authorization tests run with the fixture tests: `pnpm exec vitest run src/mocks/repository/index.test.ts src/auth/authorization.test.ts`. A browser check (`pnpm exec playwright test tests/authorization.spec.ts`) drives `tests/authorization-harness.html` by keyboard at desktop and mobile sizes; it is a review harness, not a product screen.

The e2e harness has its own reset, served only on a separate loopback control port (`CONTROL_PORT`, 4174). It restores initial balances, payees and reference reservations, and clears sessions.

Sign in with `repository.authenticate()` to obtain a frozen session; transfer submission rejects mutable or expired sessions and checks account and beneficiary ownership on every request.

## Simulated transfers

Transfer submission is available from `src/features/transfers/submit-transfer.ts`. Pass a customer session currently present in the repository, the customer's source account and beneficiary, an EUR amount in safe integer minor units, a customer-scoped idempotency key, and a mock rail. The rail outcome is configured separately with `createMockTransferRail('success' | 'failure' | 'timeout')` in `src/mocks/rail/transfer-rail.ts`; it is never part of the transfer payload.

Repeated submissions with the same customer and key return the original immutable transfer snapshot and reference. A changed source account, beneficiary, or amount is rejected as a conflict against the saved submission payload. Success writes one balanced EUR posting group; failure releases the available-funds reservation without a debit; timeout leaves the transfer pending and the amount reserved. A retry does not resubmit a timed-out transfer. `resetStore()` and `createRepository().reset()` clear transfers and idempotency records together with the fixture data and sessions.

Run the focused feature and repository tests from `core-bank/` with:

```sh
pnpm vitest run src/features/transfers/submit-transfer.test.ts src/mocks/repository/index.test.ts
```

## Demo walkthrough

Use synthetic data only. The portal shell does not yet expose these steps; the e2e harness (`pnpm --dir tests/e2e start`) does.

1. Sign in with the displayed demo account and one-time code. **Available in the e2e harness:** `demo.customer@corebank.test` / `246810`. Standalone sign-in page and `src/mocks/auth.ts` tests also cover the code rules; not mounted in the portal shell.
2. Inspect checking and savings, current and available balances, and recent activity; filter the activity list. **Available in the e2e harness.**
3. Create a beneficiary and review its masked details. **Available in the e2e harness.**
4. Prepare a **€25.00** transfer and review source, beneficiary, amount, fee, delivery estimate and reference before confirmation. **Available** in the e2e harness and in `src/features/transfers/` (the page is mounted by `src/features/transfers/index.html` and is not linked from the shell).
5. Submit once and inspect the receipt and text status. Retry the same payload as the same customer with the same idempotency key: the original reference is returned and only one debit is recorded. **Covered** by the e2e walkthrough and `src/features/transfers/transfer.test.ts`.
6. Reset (see above) and confirm the original fixture state and cleared sessions.

## Failure and access coverage

| Scenario | Expected result | Where covered |
| --- | --- | --- |
| Invalid or expired one-time code | Sign-in is rejected; expiry is distinguished; resend cooldown applies. | e2e harness. Standalone sign-in page and `src/mocks/auth.ts` tests also cover this; not mounted in the shell. |
| Insufficient funds | Rejected without overdraft or partial posting. | e2e harness and `transfer.test.ts`. |
| Deterministic simulated rail timeout | Recoverable failure; retry with the same key does not duplicate the debit. | e2e harness and `transfer.test.ts`. |
| Cancellation | Cancelled status; the hold is released. | e2e harness. |
| Operations audit | Operations role can search a read-only audit trail; customers cannot reach operations routes. | e2e harness. Target in the portal shell. |
| Session expiry / role isolation | Expired sessions lose protected access; requests are authorized for their session and object owner. | e2e harness and `transfer.test.ts`. |
| Reset | Identical fixtures restored and sessions cleared. | `src/mocks/repository/index.test.ts` and the e2e harness. |

These rows describe the harness and module tests, not the portal shell. This documentation update did not run the browser walkthrough.

## Screenshot checklist

Capture these five views:

- [ ] Sign-in.
- [ ] Desktop account overview.
- [ ] Mobile account overview.
- [ ] Transfer review.
- [ ] Transfer receipt.

For each view, check the visible **Simulation** label, synthetic data and masked account details. Check status in text as well as color, visible keyboard focus, and a usable mobile layout (single column). On validation errors, focus moves to the first invalid field; on success, focus moves to the receipt heading. Also capture available failure and operations-audit states. The e2e harness writes screenshots to `tests/e2e/test-results/` (or `ARTIFACT_DIR`). Navigation in the portal shell is a top-menu navbar, following the December 7, 2026 team discussion; the runbook's left rail is an earlier design reference.

## Other simulated modules

- **Beneficiaries:** a standalone page at `/src/features/beneficiaries/index.html`, backed by `src/mocks/coreBankMock.ts` (deterministic sample beneficiaries and a demo customer session; reloading resets the data, and `CoreBankMock.reset()` restores the fixtures and invalidates sessions). Account identifiers must contain 5–34 letters or numbers after spaces are removed; this is input validation only, and displayed identifiers are masked to their final four characters. Payments to inactive beneficiaries are rejected.
- **Demo authentication:** `src/mocks/auth.ts` is an in-memory login adapter with three synthetic identities (Ray Penber, Morgan Vale, Demo Operations; see `listDemoIdentities()`). Codes are six digits, expire after five minutes and lock after three incorrect attempts; resend has a 30-second cooldown; sessions expire after 30 minutes; `reset()` clears challenges and sessions. The code hint is shown for the simulation only.
- **Sign-in and session recovery:** `src/features/auth/` is not mounted in the shell; open `/src/features/auth/index.html` (optionally with `?path=/accounts`) after `pnpm dev`. A protected path without a session redirects to `/sign-in?returnTo=<path>`; only in-app return paths are accepted.
- **Account overview:** `src/features/account-overview/` renders masked checking and savings accounts, balances and recent activity from `src/mocks/accounts/adapter.ts` (`adapter.reset()` restores its fixtures). It is not mounted in the shell and is covered by colocated tests.

## Statements feature

`src/mocks/statements/index.ts` provides customer-owned account listing, UTC calendar-month statements and CSV downloads. After simulated sign-in, call `issueStatementSession(store, sessionData)` and pass the returned opaque capability to the statement page. The store retains only a frozen session record, not that capability, so reading or reconstructing records through `getStore()` cannot authorize a request. Authorization data is snapshotted at issuance, independent of when the statement service is created; newly issued sessions work immediately. Account ownership and expiry are checked on every statement read and download. The default service resolves the current repository on every request, so `resetStore()` revokes old capabilities while newly issued sessions can use the mounted service. Empty months have zero totals and cannot be downloaded. The standalone page mount is `src/features/statements/index.ts`; the app shell can call `mountStatementPage(root, { session })` and include `statements.css` when integrating it. The portal's **Monthly statement** page (`src/features/monthly-statement/`) is built on this service, adding the closing balance to the screen and to the CSV; the standalone page remains independently mountable.

Focused unit tests for the statement adapter and demo fixtures run with `pnpm test`. The headless browser checks live in `e2e/statements.spec.ts` and run with `pnpm test:e2e`; they open the standalone page at `/src/features/statements/demo.html` on the Vite server.

## Payment lifecycle

`src/mocks/payments/index.ts` exports `createPaymentService(repository?)` for simulated submissions, due processing, settlement, cancellation, reversal, and owner-authorized payment history. Due processing requires an active customer session and processes only that customer's due payments. Customer payment reads and mutations require the active owner session. Omitting the repository uses the default resettable mock. Immediate submissions reserve available funds in pending status; future payments reserve when they become due. Scheduled times require valid calendar dates and no finer precision than milliseconds. Reservations, settlement and reversal use the shared repository ledger: settlement consumes the reservation with a balanced posting against the clearing account, cancellation and failure release it, and reversal appends compensating entries. Payment references and transition history are synthetic and reset with the repository.

`src/features/payments/history.ts` exports `mountPaymentHistory(root, options)` as a framework-independent payment history view. It renders each status as text with ordered timestamps and exposes cancellation with a native keyboard-operable button only while scheduled or pending. Supply owner-authorized service methods through the options callbacks.

### Transfer limits and balance checks

`createPaymentService(repository, { limits })` applies configurable demo limits: `defaultPaymentLimits` is 100,000 EUR minor units (€1,000) per payment and 500,000 minor units (€5,000) per customer per UTC calendar day. These are demo assumptions, not production banking rules. A submission may include an explicit nonnegative EUR `fee` (default 0); this mock does not calculate fees. Amount plus fee is checked inclusively against both limits (exact limits are allowed) and against the source account's available balance for immediate payments. Scheduled payments are checked against the balance when they become due, and reserve amount plus fee at that point. Settlement debits and reversal restores amount plus fee through balanced ledger postings.

Each payment stores its counted UTC day: the scheduled date for a future scheduled payment, otherwise the submission date from the repository clock. A past or immediate `scheduledFor` is treated as immediate, so it cannot move a payment into another day. Scheduled, pending and posted payments consume that day's capacity across all of the customer's accounts; failed and cancelled payments release it, and reversal releases it on the original counted day. Scheduled payments can only become pending when due, so they cannot post early against another day. An identical retry returns the original payment before any limit check and consumes nothing; a changed amount, fee or other field conflicts. Invalid currencies, negative or unsafe values and rejected submissions leave payments, balances, reservations and ledger entries unchanged. Checks and mutation run synchronously inside one repository instance, so concurrent calls in this single process cannot consume the same capacity or balance. Reset clears payments and idempotency state. The store view returned by `getStore()` is a detached snapshot and is not an authorization boundary.

Payment records and live sessions are available only through the authorized payment service and authentication methods. The payment-history view tests run with `pnpm test`; the headless Chromium check is `node src/features/payments/history.browser.test.mjs`.

## Shared mock contracts

`src/shared/contracts.ts` defines boundaries for authentication/session, accounts and activity, beneficiaries, transfers, operations audit and simulation reset. `Money` in `src/shared/money.ts` represents EUR using safe-integer minor units; use `createMoney` to validate values. Demo sessions carry a customer ID, role and expiry. Payment statuses are scheduled, pending, posted, failed, cancelled, and reversed, with timestamped transitions. The interfaces alone do not implement behavior.

## Ownership and boundaries

- App shell (`src/App.tsx`, `src/main.tsx`, styles) and shared package files (`package.json`, lockfile, configs, `src/shared/`): foundation.
- Feature modules and their colocated tests: `src/features/` (`account-overview/`, `auth/`, `beneficiaries/`, `statements/`, `transfers/`).
- Mock adapters and the fixture repository: `src/mocks/` (`accounts/`, `demo-pages/`, `savings-goals/`, `subscriptions/`, `card-controls/`, `monthly-statement/`, `repository/`, `statements/`, `transfers/`, plus `auth.ts` and `coreBankMock.ts`).
- Synthetic end-to-end harness: `tests/e2e/`.
- Activity filtering and operations audit have no feature module in `src/features/` yet; those paths describe intended ownership.

All data and behavior are simulated; use synthetic data only. There are no live banking APIs, identity provider, card networks, payment rails, real credentials, or real transactions. The contract targets safe-integer EUR integer minor units, session- and owner-scoped authorization, atomic append-only double-entry postings that sum to zero per currency, pending outbound payments reducing available balance before current balance changes on posting, and transfer submission keyed by customer plus idempotency key (same-payload retry returns the original payment; different-payload reuse conflicts). The fixture repository's opening ledger postings balance to zero per currency.

## References

- [Product requirements](https://high-table.atlassian.net/wiki/spaces/SD/pages/1867777/Core+Bank+Simulation+Product+Requirements)
- [Mock contracts and runbook](https://high-table.atlassian.net/wiki/spaces/SD/pages/1835010/Core+Bank+Simulation+Mock+Contracts+and+Runbook)

## Simulation scenarios

Customer-facing simulation reads go through `src/mocks/simulation/index.ts`, which checks the active simulated session and account ownership before applying a scenario. No scenario connects to a live banking or payment service. Run the application and its tests from `core-bank/` with the pnpm commands above.
