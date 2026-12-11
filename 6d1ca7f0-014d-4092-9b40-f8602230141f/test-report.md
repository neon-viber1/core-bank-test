The combined Node test run passed all 17 tests. The strict TypeScript 5.9.3 check and `git diff --check` also passed. No CI or package/build configuration was present to run additional project checks.

1. From core-bank/, run node --experimental-strip-types --test src/mocks/repository/index.test.ts and the colocated transfer tests with Node.js 22.6 or newer.
passed: From `core-bank/`, ran `node --experimental-strip-types --test src/mocks/repository/index.test.ts src/mocks/repository/transfer.test.ts` with Node.js v22.24.0; all 17 tests passed.

2. In the transfer tests, use 99,900 minor units plus a 100-unit fee for the exact per-payment boundary and 99,901 plus 100 for the rejection. Raise synthetic test balances as needed and submit five 100,000-unit fee-inclusive payments to reach the 500,000-unit daily boundary, then verify that one additional minor unit is rejected.
passed: Transfer tests cover the exact 99,900 + 100 per-payment limit, rejection at 99,901 + 100, five fee-inclusive 100,000-unit submissions reaching the 500,000-unit daily limit, and rejection of the next minor unit.

3. Exercise scheduled and submission dates around UTC midnight, both Ray's checking and savings accounts, Mara's separate capacity, all six statuses, failure/cancellation/reversal release, identical and conflicting retries, invalid currency, insufficient fee-inclusive balance, unsafe values, and competing submissions; assert full state is unchanged on rejection and ledger groups balance to zero.
passed: Tests cover scheduled and submission UTC dates around midnight, Ray's checking and savings accounts, Mara's separate capacity, all six statuses, capacity release on failure/cancellation/reversal, identical and conflicting retries, invalid currencies, insufficient fee-inclusive balance, unsafe money, unchanged state after rejection, competing submissions, and balanced ledger groups.

4. From core-bank/, run tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts with TypeScript 5.4 or newer.
passed: Ran the specified strict `tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts` command with TypeScript 5.9.3; passed.

5. Inspect the diff to confirm the synchronous check-and-commit path has no intervening asynchronous work, reset clears all payment state, documentation states the mutable-store limitation, and repository changes are confined to core-bank/.
passed: Inspected the synchronous submission and transition paths for intervening async work, reset for clearing payment and idempotency state, and README coverage of configurable demo limits and public-store mutation. `git diff --check` passed; all changed paths are under `core-bank/`. No CI workflows or package/build configuration were present.

Frontend verification: not_applicable
This is a mock repository and documentation change with no rendered UI.