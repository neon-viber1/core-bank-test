import { mountAuditView } from './index.ts';
import { getStore } from '../../mocks/repository/index.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import './styles.css';

const operationsSession: DemoSession = {
  customerId: 'user-operations-01',
  role: 'operations',
  expiresAt: '2099-12-31T23:59:59.000Z',
};
const store = getStore();
store.sessions.push(operationsSession);
const mode = new URLSearchParams(window.location.search).get('state');
if (mode === 'secrets') {
  const firstRecord = store.auditRecords[0] as (typeof store.auditRecords)[number] & {
    mockCode?: string;
    sensitiveFields?: Record<string, string>;
    rawPayload?: string;
  };
  firstRecord.mockCode = 'MOCK-CODE-928314';
  firstRecord.sensitiveFields = { accountNumber: 'DE89370400440532013000' };
  firstRecord.rawPayload = '{"password":"do-not-expose"}';
}

const session = mode === 'denied'
  ? { customerId: 'customer-ray-01', role: 'customer' as const, expiresAt: '2099-12-31T23:59:59.000Z' }
  : operationsSession;
if (mode === 'denied') store.sessions.push(session);

const loadRecords = mode === 'error'
  ? () => Promise.reject(new Error('Sensitive request details'))
  : mode === 'empty'
    ? () => []
    : mode === 'loading'
      ? () => new Promise<never>(() => {})
      : undefined;

const root = document.querySelector<HTMLElement>('#app');
if (root) mountAuditView(root, { session, loadRecords });
