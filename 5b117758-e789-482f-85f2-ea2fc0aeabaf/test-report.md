With CLAUDECODE and AI_AGENT unset, I ran `pnpm install --frozen-lockfile`, `pnpm typecheck` (tsc -b), `pnpm lint`, `pnpm test` and `pnpm build`. All passed: 110 tests across 10 files, 10 component tests and 9 adapter tests among them. A temporary Vite page, removed afterwards, rendered the component in headless Chromium at 1440x1000 and 390x844. Both viewports showed the €75.00 and €200.00 balances, had no horizontal overflow, and a Tab keypress worked. I could not compare against the Figma frames in this run, because the Figma connector was rate limited. The only frame reference was the images a person attached to their answers, and I did not open them.

1. Run the existing focused pnpm adapter and component tests, including checking and savings, the 10000/7500 pending example, equal savings balances, masked output, customer isolation, expired session, unauthorized role, deterministic reset, and stale-response handling.
passed: `pnpm test` passed 110 tests in 10 files. These include 9 adapter tests and 10 AccountOverview component tests covering balances, masking, isolation, expiry, role, reset and stale responses.

2. Run component tests for loading, empty accounts, empty activity, error and successful retry, access denial, announced feedback, and keyboard activation of retry.
passed: The AccountOverview component tests passed. They cover loading, empty accounts, empty activity, error and retry, access denial, announcements and keyboard retry.

3. Run the applicable existing TypeScript, lint and build checks from core-bank/; report any missing foundation or unavailable scripts rather than creating unrelated infrastructure.
passed: `pnpm typecheck`, `pnpm lint` and `pnpm build` all passed after the merge.

4. Where the existing app or feature test harness is runnable, use local headless Chromium to inspect desktop and mobile layouts, keyboard interaction, and accessible states, and capture screenshots as review artifacts. If neither is runnable, report the limitation and exercise the component through the available local test harness.
passed: The component rendered in headless Chromium at 1440x1000 and 390x844 through a temporary harness page. Both showed the balances, had no horizontal overflow, and responded to Tab. Screenshots were captured.

Frontend verification: captured
Desktop and mobile screenshots of the running component are saved. The component is not mounted in the shell, so I used a temporary harness page, which I deleted. They show the masked accounts, separate current and available balances, and activity. They were not compared against the Figma frames.