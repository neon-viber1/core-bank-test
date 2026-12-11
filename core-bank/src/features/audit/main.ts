import { mountAuditView } from './index.ts';
import { createAuditAdapter, listAuditRecords } from '../../mocks/audit/index.ts';
import { registerAuthenticatedOperationsSession } from '../../mocks/audit/session-authority.ts';
import { getStore, resetStore } from '../../mocks/repository/index.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import './styles.css';

const mode = new URLSearchParams(window.location.search).get('state');
const operationsSessionInput: DemoSession = {
  customerId: 'user-operations-01',
  role: 'operations',
  expiresAt: mode === 'expiry'
    ? new Date(Date.now() + 1_500).toISOString()
    : '2099-12-31T23:59:59.000Z',
};
const operationsSession = registerAuthenticatedOperationsSession(operationsSessionInput);
const store = getStore();
if (operationsSession) store.sessions.push(operationsSession);

const session = mode === 'denied'
  ? { customerId: 'customer-ray-01', role: 'customer' as const, expiresAt: '2099-12-31T23:59:59.000Z' }
  : operationsSession;
if (mode === 'denied' && session) store.sessions.push(session);
if (mode === 'reset') setTimeout(() => resetStore(), 450);

const safeFixtureRecords = operationsSession ? listAuditRecords(operationsSession) : [];
const secretTestRecord = safeFixtureRecords[0]
  ? Object.assign({}, safeFixtureRecords[0], {
    correlationId: 'corr-MOCK-CODE-928314',
    mockCode: 'MOCK-CODE-928314',
    accountNumber: 'DE89370400440532013000',
    rawPayload: '{"password":"do-not-expose"}',
  })
  : undefined;
const secretTestAdapter = createAuditAdapter({
  records: [...safeFixtureRecords, ...(secretTestRecord ? [secretTestRecord] : [])],
});

const loadRecords = mode === 'error'
  ? () => Promise.reject(new Error('Sensitive request details'))
  : mode === 'empty'
    ? () => []
    : mode === 'loading'
      ? () => new Promise<never>(() => {})
      : mode === 'secrets'
        ? (value: DemoSession | undefined) => secretTestAdapter.list(value)
        : undefined;

const root = document.querySelector<HTMLElement>('#app');
if (root) mountAuditView(root, { session, loadRecords });
