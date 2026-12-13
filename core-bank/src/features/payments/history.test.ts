import { expect, test } from 'vitest';
import { mountPaymentHistory } from './history.ts';
import type { Payment } from '../../mocks/repository/index.ts';

const assert = {
  equal: (actual: unknown, expected: unknown) => expect(actual).toBe(expected),
  deepEqual: (actual: unknown, expected: unknown) => expect(actual).toEqual(expected),
  match: (actual: string, pattern: RegExp) => expect(actual).toMatch(pattern),
  throws: (action: () => unknown, accept: (error: unknown) => boolean) => {
    let thrown: unknown;
    try {
      action();
    } catch (error) {
      thrown = error;
    }
    expect(thrown, 'expected the action to throw').toBeDefined();
    expect(accept(thrown)).toBe(true);
  },
};

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, () => void>();
  readonly classes = new Set<string>();
  className = '';
  type = '';
  dateTime = '';
  tabIndex = 0;
  focused = false;
  textContent = '';
  readonly tagName: string;

  readonly classList = {
    add: (name: string) => this.classes.add(name),
  };

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  append(...elements: FakeElement[]): void {
    this.children.push(...elements);
  }

  replaceChildren(...elements: FakeElement[]): void {
    this.children.splice(0, this.children.length, ...elements);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  addEventListener(name: string, listener: () => void): void {
    this.listeners.set(name, listener);
  }

  querySelector(selector: string): FakeElement | null {
    if (selector.startsWith('[') && selector.endsWith(']')) {
      const [name, value] = selector.slice(1, -1).split('=');
      const expected = value?.replaceAll('"', '');
      for (const child of this.children) {
        if (child.attributes.get(name!) === expected) return child;
        const descendant = child.querySelector(selector);
        if (descendant) return descendant;
      }
      return null;
    }
    const expectedTag = selector.toUpperCase();
    for (const child of this.children) {
      if (child.tagName.toUpperCase() === expectedTag) return child;
      const descendant = child.querySelector(selector);
      if (descendant) return descendant;
    }
    return null;
  }

  focus(): void {
    this.focused = true;
  }

  findAll(selector: (element: FakeElement) => boolean): FakeElement[] {
    return this.children.flatMap((child) => [
      ...(selector(child) ? [child] : []),
      ...child.findAll(selector),
    ]);
  }
}

function createPayment(status: Payment['status'] = 'pending'): Payment {
  return {
    id: 'payment-0001',
    customerId: 'customer-ray-01',
    sourceAccountId: 'acct-checking-01',
    beneficiaryId: 'beneficiary-ray-01',
    amount: { minor: 2_500, currency: 'EUR' },
    fee: { minor: 0, currency: 'EUR' },
    countedDay: '2026-01-15',
    idempotencyKey: 'transfer-25-eur',
    status,
    history: [
      { status: 'pending', at: '2026-01-15T10:00:00.000Z', description: 'Payment created' },
      { status: 'posted', at: '2026-01-15T10:01:00.000Z', description: 'Payment posted' },
    ],
  };
}

function withFakeDocument<T>(run: () => T): T {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: (tagName: string) => new FakeElement(tagName) },
  });
  try {
    return run();
  } finally {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else Reflect.deleteProperty(globalThis, 'document');
  }
}

function rootElement(): FakeElement {
  return new FakeElement('main');
}

function button(root: FakeElement): FakeElement | undefined {
  return root.findAll((element) => element.tagName === 'button')[0];
}

function alert(root: FakeElement): FakeElement | undefined {
  return root.findAll((element) => element.attributes.get('role') === 'alert')[0];
}

test('history renders readable status and ordered timestamped transitions', () => {
  withFakeDocument(() => {
    const root = rootElement();
    mountPaymentHistory(root as unknown as HTMLElement, {
      getPayments: () => [createPayment()],
      cancelPayment: () => createPayment('cancelled'),
    });

    const rendered = root.findAll((element) => element.tagName === 'time');
    assert.deepEqual(rendered.map((element) => element.dateTime), [
      '2026-01-15T10:00:00.000Z',
      '2026-01-15T10:01:00.000Z',
    ]);
    assert.equal(root.findAll((element) => element.textContent === 'Status: pending').length, 1);
    assert.equal(button(root)?.textContent, 'Cancel payment');
  });
});

test('failed cancellation refreshes a payment that posted after rendering', () => {
  withFakeDocument(() => {
    const root = rootElement();
    let status: Payment['status'] = 'pending';
    mountPaymentHistory(root as unknown as HTMLElement, {
      getPayments: () => [createPayment(status)],
      cancelPayment: () => {
        status = 'posted';
        throw new Error('Cannot cancel a payment in posted status');
      },
    });

    button(root)?.listeners.get('click')?.();

    assert.equal(root.findAll((element) => element.textContent === 'Status: posted').length, 1);
    assert.equal(button(root), undefined);
    assert.match(alert(root)?.textContent ?? '', /latest status is shown/);
    assert.equal(root.findAll((element) => element.textContent === 'Status: posted')[0]?.focused, true);
  });
});

test('expired session feedback replaces stale payment controls', () => {
  withFakeDocument(() => {
    const root = rootElement();
    let sessionActive = true;
    mountPaymentHistory(root as unknown as HTMLElement, {
      getPayments: () => {
        if (!sessionActive) throw new Error('An active customer session is required');
        return [createPayment()];
      },
      cancelPayment: () => {
        sessionActive = false;
        throw new Error('An active customer session is required');
      },
    });

    button(root)?.listeners.get('click')?.();

    assert.match(alert(root)?.textContent ?? '', /session may have expired/);
    assert.equal(button(root), undefined);
    assert.equal(alert(root)?.focused, true);
  });
});

test('an unavailable history is explained without rendering stale controls', () => {
  withFakeDocument(() => {
    const root = rootElement();
    mountPaymentHistory(root as unknown as HTMLElement, {
      getPayments: () => {
        throw new Error('unauthorized');
      },
      cancelPayment: () => createPayment('cancelled'),
    });

    assert.match(alert(root)?.textContent ?? '', /session may have expired/);
    assert.equal(button(root), undefined);
  });
});

test('failed cancellation of a later payment focuses that payment, not the first', () => {
  withFakeDocument(() => {
    const root = rootElement();
    let secondStatus: Payment['status'] = 'pending';
    mountPaymentHistory(root as unknown as HTMLElement, {
      getPayments: () => [
        { ...createPayment('pending'), id: 'payment-0001' },
        { ...createPayment(secondStatus), id: 'payment-0002' },
      ],
      cancelPayment: () => {
        secondStatus = 'posted';
        throw new Error('Cannot cancel a payment in posted status');
      },
    });

    const buttons = root.findAll((element) => element.tagName === 'button');
    buttons[1]?.listeners.get('click')?.();

    const statuses = root.findAll((element) => element.attributes.get('role') === 'status');
    assert.equal(statuses.length, 2);
    assert.equal(statuses[0]?.focused, false);
    assert.equal(statuses[1]?.textContent, 'Status: posted');
    assert.equal(statuses[1]?.focused, true);
  });
});
