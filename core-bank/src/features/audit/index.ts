import type { AuditRecord, DemoSession } from '../../mocks/repository/index.ts';
import { AuditAccessError, listAuditRecords, sanitizeAuditRecords } from '../../mocks/audit/index.ts';
import { isActiveOperationsSession } from '../../mocks/audit/session-authority.ts';

export type AuditViewState = 'loading' | 'ready' | 'empty' | 'error' | 'denied';

export type AuditViewOptions = {
  session?: DemoSession;
  loadRecords?: (session: DemoSession | undefined) => Promise<AuditRecord[]> | AuditRecord[];
};

export function filterAuditRecords(records: AuditRecord[], query: string): AuditRecord[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return records;

  return records.filter((record) =>
    [record.actor, record.action, record.result, record.timestamp, record.correlationId]
      .some((value) => value.toLowerCase().includes(normalizedQuery)),
  );
}

export function mountAuditView(root: HTMLElement, options: AuditViewOptions = {}): () => void {
  const loadRecords = options.loadRecords ?? ((session) => listAuditRecords(session));
  let allRecords: AuditRecord[] = [];
  let state: AuditViewState = 'loading';
  let query = '';
  let errorMessage = '';
  let disposed = false;
  const accessCheckTimer = setInterval(() => verifyAccess(), 150);

  const denyAccess = (): void => {
    if (disposed) return;
    state = 'denied';
    allRecords = [];
    query = '';
    errorMessage = '';
    if (accessCheckTimer) clearInterval(accessCheckTimer);
    render();
  };

  const verifyAccess = (): boolean => {
    if (isActiveOperationsSession(options.session)) return true;
    denyAccess();
    return false;
  };

  function render(): void {
    if (disposed) return;
    root.replaceChildren();
    root.className = 'audit-page';

    const heading = document.createElement('header');
    heading.className = 'audit-header';
    const titleBlock = document.createElement('div');
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = 'OPERATIONS / RECORDS';
    const title = document.createElement('h1');
    title.textContent = 'Audit trail';
    const description = document.createElement('p');
    description.className = 'intro';
    description.textContent = 'Review simulated activity across the banking portal.';
    titleBlock.append(eyebrow, title, description);
    const simulation = document.createElement('span');
    simulation.className = 'simulation-badge';
    simulation.textContent = 'Simulation';
    heading.append(titleBlock, simulation);

    const toolbar = document.createElement('div');
    toolbar.className = 'audit-toolbar';
    const filterLabel = document.createElement('label');
    filterLabel.htmlFor = 'audit-filter';
    filterLabel.textContent = 'Filter audit records';
    const filter = document.createElement('input');
    filter.id = 'audit-filter';
    filter.type = 'search';
    filter.placeholder = 'Search audit records';
    filter.value = query;
    filter.autocomplete = 'off';
    filter.disabled = state === 'denied';
    filter.setAttribute('aria-describedby', 'audit-filter-help');
    filter.addEventListener('input', () => {
      if (!verifyAccess()) return;
      const selectionStart = filter.selectionStart ?? filter.value.length;
      const selectionEnd = filter.selectionEnd ?? selectionStart;
      const selectionDirection = filter.selectionDirection ?? 'none';
      query = filter.value;
      render();
      const updatedFilter = root.querySelector<HTMLInputElement>('#audit-filter');
      updatedFilter?.focus();
      updatedFilter?.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    });
    const filterHelp = document.createElement('span');
    filterHelp.id = 'audit-filter-help';
    filterHelp.className = 'filter-help';
    filterHelp.textContent = 'Search by actor, action, result, timestamp, or correlation ID.';
    toolbar.append(filterLabel, filter, filterHelp);

    const content = document.createElement('section');
    content.className = 'audit-content';
    content.setAttribute('aria-live', 'polite');
    if (state === 'loading') {
      content.setAttribute('aria-busy', 'true');
      content.textContent = 'Loading audit records…';
    } else if (state === 'denied') {
      content.setAttribute('role', 'alert');
      content.textContent = 'Access denied. Sign in with an active operations account to view audit records.';
    } else if (state === 'error') {
      content.setAttribute('role', 'alert');
      content.textContent = errorMessage || 'Audit records could not be loaded. Try again.';
    } else {
      const records = filterAuditRecords(allRecords, query);
      if (records.length === 0) {
        content.classList.add('empty-state');
        content.textContent = query
          ? 'No audit records match your filter.'
          : 'No audit records are available.';
      } else {
        content.append(createAuditTable(records), createAuditCards(records));
      }
    }

    root.append(heading, toolbar, content);
  }

  const cleanup = (): void => {
    disposed = true;
    if (accessCheckTimer) clearInterval(accessCheckTimer);
    root.replaceChildren();
  };

  render();
  if (!verifyAccess()) return cleanup;

  Promise.resolve()
    .then(() => disposed ? undefined : loadRecords(options.session))
    .then((records) => {
      if (!records || disposed || !verifyAccess()) return;
      allRecords = sanitizeAuditRecords(records);
      state = 'ready';
      render();
    })
    .catch((error: unknown) => {
      if (disposed || !verifyAccess()) return;
      state = error instanceof AuditAccessError ? 'denied' : 'error';
      errorMessage = state === 'error' ? 'Audit records could not be loaded. Try again.' : '';
      render();
    });

  return cleanup;
}

function createAuditTable(records: AuditRecord[]): HTMLTableElement {
  const table = document.createElement('table');
  table.className = 'audit-table';
  const caption = document.createElement('caption');
  caption.className = 'visually-hidden';
  caption.textContent = 'Operations audit records';
  table.append(caption);
  const headers = ['Actor', 'Action', 'Result', 'Timestamp', 'Correlation ID'];
  const head = table.createTHead();
  const headerRow = head.insertRow();
  for (const label of headers) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    headerRow.append(cell);
  }
  const body = table.createTBody();
  for (const record of records) {
    const row = body.insertRow();
    for (const value of [record.actor, record.action, record.result, record.timestamp, record.correlationId]) {
      const cell = row.insertCell();
      cell.textContent = value;
    }
  }
  return table;
}

function createAuditCards(records: AuditRecord[]): HTMLUListElement {
  const list = document.createElement('ul');
  list.className = 'audit-cards';
  const fields: Array<[string, keyof AuditRecord]> = [
    ['Actor', 'actor'],
    ['Action', 'action'],
    ['Result', 'result'],
    ['Timestamp', 'timestamp'],
    ['Correlation ID', 'correlationId'],
  ];
  for (const record of records) {
    const item = document.createElement('li');
    const definitionList = document.createElement('dl');
    for (const [label, key] of fields) {
      const term = document.createElement('dt');
      term.textContent = label;
      const value = document.createElement('dd');
      value.textContent = record[key];
      definitionList.append(term, value);
    }
    item.append(definitionList);
    list.append(item);
  }
  return list;
}
