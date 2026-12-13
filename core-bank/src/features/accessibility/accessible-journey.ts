export {};

const signInForm = requiredElement<HTMLFormElement>('sign-in-form');
const codeInput = requiredElement<HTMLInputElement>('one-time-code');
const codeError = requiredElement<HTMLParagraphElement>('code-error');
const signInButton = requiredElement<HTMLButtonElement>('sign-in-submit');
const signInPanel = requiredElement<HTMLElement>('sign-in-panel');
const accountPanel = requiredElement<HTMLElement>('account-panel');
const accountsTitle = requiredElement<HTMLHeadingElement>('accounts-title');
const accountOverview = requiredElement<HTMLElement>('account-overview');
const menuToggle = requiredElement<HTMLButtonElement>('menu-toggle');
const navigation = requiredElement<HTMLElement>('primary-navigation');
const navigationLinks = Array.from(navigation.querySelectorAll<HTMLAnchorElement>('[data-page]'));
const transferPanel = requiredElement<HTMLElement>('transfer-panel');
const transferTitle = requiredElement<HTMLHeadingElement>('transfer-title');
const transferForm = requiredElement<HTMLFormElement>('transfer-form');
const amountInput = requiredElement<HTMLInputElement>('transfer-amount');
const amountError = requiredElement<HTMLParagraphElement>('amount-error');
const beneficiarySelect = requiredElement<HTMLSelectElement>('beneficiary');
const reviewPanel = requiredElement<HTMLElement>('review-panel');
const reviewTitle = requiredElement<HTMLHeadingElement>('review-title');
const statusMessage = requiredElement<HTMLElement>('status-message');
const receiptPanel = requiredElement<HTMLElement>('receipt-panel');
const receiptTitle = requiredElement<HTMLHeadingElement>('receipt-title');
const retryButton = requiredElement<HTMLButtonElement>('retry-transfer');
const confirmTransferButton = requiredElement<HTMLButtonElement>('confirm-transfer');

function requiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Missing required interface element: ${id}`);
  }
  return element as T;
}

function announce(message: string): void {
  statusMessage.textContent = '';
  window.requestAnimationFrame(() => {
    statusMessage.textContent = message;
  });
}

function focusHeading(heading: HTMLElement): void {
  heading.focus();
  heading.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'nearest',
  });
}

function setFieldError(
  input: HTMLInputElement,
  error: HTMLParagraphElement,
  message: string,
  hintId: string,
): void {
  error.textContent = message;
  error.hidden = false;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', `${hintId} ${error.id}`);
  input.focus();
}

function clearFieldError(input: HTMLInputElement, error: HTMLParagraphElement, hintId: string): void {
  error.hidden = true;
  error.textContent = '';
  input.removeAttribute('aria-invalid');
  input.setAttribute('aria-describedby', hintId);
}

function updateNavigationVisibility(): void {
  const authenticated = signInPanel.hidden;
  const compact = window.matchMedia('(max-width: 640px)').matches;
  menuToggle.hidden = !authenticated || !compact;
  if (!authenticated) {
    navigation.hidden = true;
    return;
  }
  if (!compact) {
    navigation.hidden = false;
  } else if (menuToggle.getAttribute('aria-expanded') !== 'true') {
    navigation.hidden = true;
  }
}

function setNavigationExpanded(expanded: boolean, restoreFocus = false): void {
  menuToggle.setAttribute('aria-expanded', String(expanded));
  menuToggle.setAttribute('aria-label', expanded ? 'Close navigation' : 'Open navigation');
  navigation.hidden = !expanded;
  if (restoreFocus) {
    menuToggle.focus();
  }
}

function selectPage(page: 'accounts' | 'transfer'): void {
  for (const link of navigationLinks) {
    if (link.dataset.page === page) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }

  transferPanel.hidden = page !== 'transfer';
  if (page === 'transfer') {
    accountOverview.hidden = true;
    reviewPanel.hidden = true;
    receiptPanel.hidden = true;
    transferForm.hidden = false;
    focusHeading(transferTitle);
  } else {
    accountOverview.hidden = false;
    focusHeading(accountsTitle);
  }

  if (window.matchMedia('(max-width: 640px)').matches) {
    setNavigationExpanded(false);
  }
}

const AVAILABLE_MINOR = 250000;
const FEE_MINOR = 50;

/** Parses a typed euro amount into whole minor units; null when not a plain amount with at most two decimals. */
function parseAmountMinor(raw: string): number | null {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function validateAmountMinor(raw: string, minor: number | null): string | null {
  if (minor === null && raw.trim() === '') return 'Enter a transfer amount greater than €0.00.';
  if (minor === null) return 'Enter an amount in euros with at most two decimal places, such as 25.00.';
  if (minor < 1) return 'Enter a transfer amount greater than €0.00.';
  if (minor + FEE_MINOR > AVAILABLE_MINOR) {
    return 'Insufficient funds: the amount plus the €0.50 fee must be €2,500.00 or less.';
  }
  return null;
}

signInForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (signInForm.getAttribute('aria-busy') === 'true') return;
  const code = codeInput.value.trim();
  if (!/^[0-9]{6}$/.test(code)) {
    setFieldError(codeInput, codeError, 'Enter the 6-digit demo code.', 'code-hint');
    return;
  }
  if (code === '000000') {
    setFieldError(codeInput, codeError, 'This demo code has expired. Request a new code to continue.', 'code-hint');
    return;
  }
  if (code !== '246810') {
    setFieldError(codeInput, codeError, 'That code is not correct. Check the demo code and try again.', 'code-hint');
    return;
  }

  clearFieldError(codeInput, codeError, 'code-hint');
  signInForm.setAttribute('aria-busy', 'true');
  signInButton.disabled = true;
  announce('Checking demo code…');
  window.setTimeout(() => {
    signInForm.removeAttribute('aria-busy');
    signInButton.disabled = false;
    signInPanel.hidden = true;
    accountPanel.hidden = false;
    updateNavigationVisibility();
    announce('Signed in as Ray Penber. Your simulated accounts are ready.');
    focusHeading(accountsTitle);
  }, 120);
});

codeInput.addEventListener('input', () => clearFieldError(codeInput, codeError, 'code-hint'));

menuToggle.addEventListener('click', () => {
  const expanded = menuToggle.getAttribute('aria-expanded') !== 'true';
  setNavigationExpanded(expanded);
  if (expanded) {
    announce('Navigation opened.');
  } else {
    announce('Navigation closed.');
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
    setNavigationExpanded(false, true);
    announce('Navigation closed.');
  }
});

for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-page]'))) {
  link.addEventListener('click', (event: MouseEvent) => {
    event.preventDefault();
    selectPage(link.dataset.page === 'transfer' ? 'transfer' : 'accounts');
  });
}

menuToggle.hidden = true;
window.addEventListener('resize', updateNavigationVisibility);

transferForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const minor = parseAmountMinor(amountInput.value);
  const amountMessage = validateAmountMinor(amountInput.value, minor);
  if (amountMessage || minor === null) {
    setFieldError(amountInput, amountError, amountMessage ?? 'Enter a transfer amount greater than €0.00.', 'amount-hint');
    return;
  }

  clearFieldError(amountInput, amountError, 'amount-hint');
  const beneficiary = beneficiarySelect.selectedOptions[0]?.textContent?.split(' · ')[0] ?? 'Ari Kato';
  const formattedAmount = new Intl.NumberFormat('en-IE', {
    style: 'currency',
    currency: 'EUR',
  }).format(minor / 100);

  document.getElementById('review-source')!.textContent = 'Checking · •••• 0042';
  document.getElementById('review-beneficiary')!.textContent = beneficiary;
  document.getElementById('review-amount')!.textContent = formattedAmount;
  document.getElementById('receipt-beneficiary')!.textContent = beneficiary;
  document.getElementById('receipt-amount')!.textContent = formattedAmount;
  reviewPanel.hidden = false;
  receiptPanel.hidden = true;
  transferForm.hidden = true;
  retryButton.hidden = true;
  announce('Transfer details ready for review.');
  focusHeading(reviewTitle);
});

amountInput.addEventListener('input', () => clearFieldError(amountInput, amountError, 'amount-hint'));

function completeTransfer(): void {
  if (reviewPanel.getAttribute('aria-busy') === 'true') return;
  reviewPanel.setAttribute('aria-busy', 'true');
  confirmTransferButton.disabled = true;
  retryButton.disabled = true;
  announce('Submitting simulated transfer…');
  window.setTimeout(() => {
    reviewPanel.removeAttribute('aria-busy');
    confirmTransferButton.disabled = false;
    retryButton.disabled = false;
    reviewPanel.hidden = true;
    receiptPanel.hidden = false;
    announce('Transfer complete. Your simulated receipt is ready.');
    focusHeading(receiptTitle);
  }, 120);
}

document.getElementById('simulate-failure')!.addEventListener('click', () => {
  retryButton.hidden = false;
  announce('We could not complete the simulated transfer because of a connection issue. Your details are saved. Try again.');
  retryButton.focus();
});

document.getElementById('confirm-transfer')!.addEventListener('click', completeTransfer);
retryButton.addEventListener('click', completeTransfer);

document.getElementById('new-transfer')!.addEventListener('click', () => {
  amountInput.value = '';
  clearFieldError(amountInput, amountError, 'amount-hint');
  reviewPanel.hidden = true;
  receiptPanel.hidden = true;
  transferForm.hidden = false;
  amountInput.focus();
  announce('A new simulated transfer is ready.');
});

updateNavigationVisibility();
