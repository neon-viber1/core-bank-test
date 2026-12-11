import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const testDirectory = dirname(fileURLToPath(import.meta.url));
const readmePath = resolve(testDirectory, '..', 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const requiredSections = [
  '## Setup and reset',
  '## Demo walkthrough (target, not currently runnable)',
  '## Failure and access coverage (targets, not currently runnable)',
  '## Screenshot checklist',
  '## Ownership and boundaries',
  '## References',
];
const requiredContent = [
  'two customers',
  'three masked customer accounts',
  'two beneficiaries',
  'one operations user',
  'getStore()',
  'resetStore()',
  'createRepository()',
  'createFreshStore()',
  'replaces the nested fixture graph and clears sessions',
  'node --experimental-strip-types --test src/mocks/repository/index.test.ts',
  'tsc --noEmit --strict',
  'Sign in',
  'checking and savings',
  'filter the activity list',
  'create a beneficiary',
  '€25.00',
  'delivery estimate',
  'same idempotency key',
  'the original reference is returned and only one debit is recorded',
  'fixture inspection and reset are available',
  'Invalid or expired one-time code',
  'expired one-time code',
  'resend cooldown',
  'Insufficient funds',
  'without overdraft',
  'simulated rail timeout',
  'Cancellation',
  'Operations audit',
  'read-only audit trail',
  'session expiry',
  'role isolation',
  'reset',
  'Sign-in',
  'Desktop account overview',
  'Mobile account overview',
  'Transfer review',
  'Transfer receipt',
  'Simulation',
  'synthetic data and masked account details',
  'status in text as well as color',
  'visible keyboard focus',
  'usable mobile layout',
  'first invalid field',
  'receipt heading',
  'no navigation is implemented',
  'top-menu navbar',
  'app shell and shared package files',
  'src/features/',
  'src/mocks/',
  'colocated tests',
  'no live banking APIs',
  'identity provider',
  'card networks',
  'payment rails',
  'real credentials',
  'real transactions',
  'integer minor units',
  'opening ledger postings balance to zero per currency',
  'contract targets safe-integer EUR money',
  'session- and owner-scoped authorization',
  'atomic append-only double-entry postings',
  'reducing available balance before current balance changes on posting',
  'different-payload reuse conflicts',
  'scheduled, pending, posted, failed, cancelled, and reversed',
  'https://high-table.atlassian.net/wiki/spaces/SD/pages/1867777/Core+Bank+Simulation+Product+Requirements',
  'https://high-table.atlassian.net/wiki/spaces/SD/pages/1835010/Core+Bank+Simulation+Mock+Contracts+and+Runbook',
];

const failures = [];
for (const section of requiredSections) {
  if (!readme.includes(section)) failures.push(`Missing required section: ${section}`);
}
for (const content of requiredContent) {
  if (!readme.toLowerCase().includes(content.toLowerCase())) {
    failures.push(`Missing required content: ${content}`);
  }
}

const localLinks = [...readme.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)]
  .map(([, target]) => target)
  .filter((target) => !/^[a-z][a-z\d+.-]*:/i.test(target) && !target.startsWith('#'));
for (const target of localLinks) {
  const path = target.split('#')[0];
  if (path && !existsSync(resolve(dirname(readmePath), path))) {
    failures.push(`Broken local link: ${target}`);
  }
}

if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Documentation check passed: ${requiredSections.length} sections, ${requiredContent.length} content requirements, ${localLinks.length} local links.`);
}
