import type { Payment } from '../../mocks/repository/index.ts';

export type PaymentHistoryOptions = {
  getPayments: () => Payment[];
  cancelPayment: (paymentId: string) => Payment;
};

export function mountPaymentHistory(root: HTMLElement, options: PaymentHistoryOptions): () => void {
  function render(): void {
    const heading = document.createElement('h1');
    heading.textContent = 'Payment history';
    heading.tabIndex = -1;
    const content = document.createElement('div');
    content.className = 'payment-history__items';
    const payments = options.getPayments();

    if (payments.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'No payments yet.';
      content.append(empty);
    }

    for (const payment of payments) {
      const article = document.createElement('article');
      article.className = 'payment-history__item';
      const title = document.createElement('h2');
      title.textContent = `Payment ${payment.id}`;
      const status = document.createElement('p');
      status.className = 'payment-history__status';
      status.setAttribute('role', 'status');
      status.textContent = `Status: ${payment.status}`;
      const amount = document.createElement('p');
      amount.textContent = `Amount: €${(payment.amount.minor / 100).toFixed(2)}`;
      const historyHeading = document.createElement('h3');
      historyHeading.textContent = 'Status history';
      const history = document.createElement('ol');
      history.setAttribute('aria-label', `Status history for payment ${payment.id}`);

      for (const transition of payment.history) {
        const entry = document.createElement('li');
        const time = document.createElement('time');
        time.dateTime = transition.at;
        time.textContent = transition.at;
        const description = document.createElement('span');
        description.textContent = ` — ${transition.status}: ${transition.description}`;
        entry.append(time, description);
        history.append(entry);
      }

      article.append(title, status, amount, historyHeading, history);
      if (payment.status === 'scheduled' || payment.status === 'pending') {
        const cancelButton = document.createElement('button');
        cancelButton.type = 'button';
        cancelButton.className = 'payment-history__cancel';
        cancelButton.textContent = 'Cancel payment';
        cancelButton.setAttribute('aria-label', `Cancel payment ${payment.id}`);
        cancelButton.addEventListener('click', () => {
          options.cancelPayment(payment.id);
          render();
          root.querySelector('h1')?.focus();
        });
        article.append(cancelButton);
      }
      content.append(article);
    }

    root.classList.add('payment-history');
    root.replaceChildren(heading, content);
  }

  render();
  return render;
}
