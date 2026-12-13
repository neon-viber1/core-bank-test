Node v22.24.0. `pnpm exec vitest run`: 4 files and 17 tests passed, including index.test.ts. `node --experimental-strip-types --test src/mocks/repository/transfer.test.ts`: 17 passed, 0 failed. `pnpm exec tsc -b`: clean. `pnpm build`: succeeded. The strict tsc command on index.ts passed with `--ignoreConfig` added, which the installed TypeScript requires when a tsconfig is present. The planned command `node --test index.test.ts transfer.test.ts` cannot run index.test.ts, because upstream converted it to vitest. Playwright e2e was not run.

1. From core-bank/, run node --experimental-strip-types --test src/mocks/repository/index.test.ts and the colocated transfer tests with Node.js 22.6 or newer.
incorrect: The planned `node --experimental-strip-types --test index.test.ts` fails with ERR_MODULE_NOT_FOUND for 'vitest', because upstream converted index.test.ts to vitest. I ran `pnpm exec vitest run` instead (4 files, 17 tests passed) and the node:test transfer.test.ts file with node (17 passed, 0 failed).

2. In the transfer tests, use 99,900 minor units plus a 100-unit fee for the exact per-payment boundary and 99,901 plus 100 for the rejection. Raise synthetic test balances as needed and submit five 100,000-unit fee-inclusive payments to reach the 500,000-unit daily boundary, then verify that one additional minor unit is rejected.
passed: transfer.test.ts passes on Node 22.24.0. It covers the exact per-payment boundary (99,900 + 100 accepted, 99,901 + 100 rejected) and the 500,000 daily boundary.

3. Exercise scheduled and submission dates around UTC midnight, both Ray's checking and savings accounts, Mara's separate capacity, all six statuses, failure/cancellation/reversal release, identical and conflicting retries, invalid currency, insufficient fee-inclusive balance, unsafe values, and competing submissions; assert full state is unchanged on rejection and ledger groups balance to zero.
passed: transfer.test.ts passes 17 of 17. It covers UTC-midnight scheduling, both of Ray's accounts, Mara's separate capacity, status transitions, retries and conflicts, invalid and unsafe money, insufficient fee-inclusive balance, concurrent submissions, unchanged state on rejection and zero-sum ledger groups.

4. From core-bank/, run tsc --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts with TypeScript 5.4 or newer.
passed: `pnpm exec tsc --ignoreConfig --noEmit --strict --target ES2022 --module preserve --moduleResolution bundler --allowImportingTsExtensions src/mocks/repository/index.ts` exited 0. `tsc -b` and `pnpm build` also pass.

5. Inspect the diff to confirm the synchronous check-and-commit path has no intervening asynchronous work, reset clears all payment state, documentation states the mutable-store limitation, and repository changes are confined to core-bank/.
passed: Changes from the base ref are all under core-bank/. The submit and transition paths contain no await. README documents that reset clears payments and idempotency state, and that direct mutation through getStore() bypasses these checks.

Frontend verification: not_applicable
This round changes only documentation, test configuration and mock repository tests. No rendered UI changed.