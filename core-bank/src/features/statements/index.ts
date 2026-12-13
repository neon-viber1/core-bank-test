import {
  createStatementService,
  NoStatementError,
  StatementAccessDeniedError,
  type StatementSessionCapability,
  type Statement,
  type StatementService,
} from '../../mocks/statements/index.ts';
import { getStore } from '../../mocks/repository/index.ts';

export type StatementPageOptions = {
  session: StatementSessionCapability | undefined;
  service?: StatementService;
  initialMonth?: string;
};

export async function mountStatementPage(
  root: HTMLElement,
  options: StatementPageOptions,
): Promise<void> {
  const service = options.service ?? createStatementService(() => getStore());
  root.replaceChildren();
  const page = element('section', 'statement-page');
  const heading = element('h1');
  heading.textContent = 'Download a statement';
  const simulationLabel = element('p', 'simulation-label');
  simulationLabel.textContent = 'Simulation · Synthetic statement data';
  const form = element('div', 'statement-controls');
  const accountLabel = element('label');
  accountLabel.textContent = 'Account';
  const accountSelect = element('select');
  accountSelect.id = 'statement-account';
  accountLabel.htmlFor = accountSelect.id;
  const monthLabel = element('label');
  monthLabel.textContent = 'Statement month';
  const monthInput = element('input');
  monthInput.id = 'statement-month';
  monthInput.type = 'month';
  monthInput.value = options.initialMonth ?? new Date().toISOString().slice(0, 7);
  monthLabel.htmlFor = monthInput.id;
  const status = element('p', 'statement-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const details = element('div', 'statement-details');
  const download = element('button');
  download.type = 'button';
  download.textContent = 'Download CSV statement';
  download.disabled = true;

  form.append(accountLabel, accountSelect, monthLabel, monthInput);
  page.append(heading, simulationLabel, form, status, details, download);
  root.append(page);

  let activeStatement: Statement | undefined;
  const showAccessDenied = (error: unknown): boolean => {
    if (!(error instanceof StatementAccessDeniedError)) return false;
    status.textContent = error.message;
    details.replaceChildren();
    activeStatement = undefined;
    download.disabled = true;
    return true;
  };

  const refresh = async (): Promise<void> => {
    status.textContent = 'Loading statement…';
    details.replaceChildren();
    download.disabled = true;
    activeStatement = undefined;
    try {
      const statement = service.getStatement(
        options.session,
        accountSelect.value,
        monthInput.value,
      );
      activeStatement = statement;
      if (statement.rows.length === 0) {
        status.textContent = `No statement is available for ${statement.month}.`;
        return;
      }
      status.textContent = `${statement.rows.length} posted ${statement.rows.length === 1 ? 'entry' : 'entries'} for ${statement.month}.`;
      details.append(renderStatementSummary(statement));
      download.disabled = false;
    } catch (error) {
      if (showAccessDenied(error)) return;
      status.textContent = 'The statement could not be loaded. Try again.';
    }
  };

  accountSelect.addEventListener('change', () => void refresh());
  monthInput.addEventListener('change', () => void refresh());
  download.addEventListener('click', async () => {
    if (!activeStatement || download.disabled) return;
    const accountId = accountSelect.value;
    const month = monthInput.value;
    if (activeStatement.accountId !== accountId || activeStatement.month !== month) return;
    download.disabled = true;
    status.textContent = 'Preparing your download…';
    try {
      const csv = service.downloadCsv(options.session, accountId, month);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = element('a');
      link.href = url;
      link.download = `statement-${accountId}-${month}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      status.textContent = 'Statement downloaded.';
    } catch (error) {
      if (showAccessDenied(error)) return;
      if (error instanceof NoStatementError) activeStatement = undefined;
      status.textContent = error instanceof NoStatementError
        ? error.message
        : 'The statement could not be downloaded. Try again.';
    } finally {
      if (activeStatement?.rows.length) download.disabled = false;
    }
  });

  try {
    status.textContent = 'Loading your accounts…';
    const accounts = service.listAccounts(options.session);
    if (accounts.length === 0) {
      status.textContent = 'No accounts are available for this customer.';
      return;
    }
    for (const account of accounts) {
      const option = element('option');
      option.value = account.id;
      option.textContent = `${account.kind === 'checking' ? 'Checking' : 'Savings'} · ${account.maskedNumber}`;
      accountSelect.append(option);
    }
    await refresh();
  } catch (error) {
    if (!showAccessDenied(error)) status.textContent = 'Accounts could not be loaded. Try again.';
  }
}

function renderStatementSummary(statement: Statement): HTMLElement {
  const section = element('section', 'statement-summary');
  const title = element('h2');
  title.textContent = `${statement.month} statement · ${statement.maskedAccountNumber}`;
  const list = element('ul');
  for (const [label, value] of [
    ['Credits', formatEur(statement.creditsMinor)],
    ['Debits', formatEur(statement.debitsMinor)],
    ['Net total', formatSignedEur(statement.netMinor)],
  ]) {
    const item = element('li');
    const name = element('span');
    name.textContent = label;
    const amount = element('strong');
    amount.textContent = value;
    item.append(name, amount);
    list.append(item);
  }
  const table = element('table');
  const caption = element('caption');
  caption.textContent = 'Posted entries';
  const header = element('tr');
  for (const label of ['Date', 'Description', 'Amount']) {
    const cell = element('th');
    cell.scope = 'col';
    cell.textContent = label;
    header.append(cell);
  }
  const head = element('thead');
  head.append(header);
  const body = element('tbody');
  for (const row of statement.rows) {
    const tableRow = element('tr');
    const date = element('td');
    date.textContent = row.date;
    const description = element('td');
    description.textContent = row.description;
    const amount = element('td');
    amount.textContent = formatSignedEur(row.amountMinor);
    tableRow.append(date, description, amount);
    body.append(tableRow);
  }
  table.append(caption, head, body);
  section.append(title, list, table);
  return section;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  return node;
}

function formatEur(minor: number): string {
  const absolute = Math.abs(minor);
  return `€${minor < 0 ? '-' : ''}${Math.floor(absolute / 100).toLocaleString('en-IE')}.${String(absolute % 100).padStart(2, '0')}`;
}

function formatSignedEur(minor: number): string {
  return `${minor > 0 ? '+' : ''}${formatEur(minor)}`;
}
