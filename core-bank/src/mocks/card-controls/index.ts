import { createDemoGateway, type DemoGatewayOptions, type DemoRequestContext } from '../demo-pages/gateway.ts';
import { createDemoStore } from '../demo-pages/storage.ts';
import type { DemoSession, MockRepository } from '../repository/index.ts';

export type CardSettings = {
  frozen: boolean;
  onlinePurchases: boolean;
  /** EUR minor units per month, or null for no limit. */
  monthlyLimitMinor: number | null;
};

export type CardControls = CardSettings & { maskedNumber: string };

export class CardControlsValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CardControlsValidationError';
  }
}

export type CardControlsAdapter = {
  repository: MockRepository;
  /** Null when there is no card to show (the Empty data scenario); writes then change nothing. */
  getCardControls: (session: DemoSession | null) => Promise<CardControls | null>;
  setFrozen: (session: DemoSession | null, frozen: boolean) => Promise<CardControls | null>;
  setOnlinePurchases: (session: DemoSession | null, enabled: boolean) => Promise<CardControls | null>;
  setMonthlyLimit: (session: DemoSession | null, limitMinor: number | null) => Promise<CardControls | null>;
  failNext: (count?: number) => void;
};

const maskedNumbers: Readonly<Record<string, string>> = {
  'customer-ray-01': '•••• 4821',
  'customer-mara-02': '•••• 7305',
};

type Stored = Record<string, CardSettings>;

const defaults = (): CardSettings => ({ frozen: false, onlinePurchases: true, monthlyLimitMinor: null });

const isLimit = (value: unknown): value is number | null =>
  value === null || (Number.isSafeInteger(value) && (value as number) > 0);

function isStored(value: unknown): value is Stored {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((settings: unknown) => {
    const candidate = settings as Partial<CardSettings> | null;
    return (
      typeof candidate?.frozen === 'boolean' &&
      typeof candidate.onlinePurchases === 'boolean' &&
      isLimit(candidate.monthlyLimitMinor)
    );
  });
}

export function createCardControlsAdapter(options: DemoGatewayOptions & { storage?: Storage } = {}): CardControlsAdapter {
  const gateway = createDemoGateway(options);
  const store = createDemoStore<Stored>({
    key: 'core-bank:card-controls',
    seed: () => ({}),
    isValid: isStored,
    repository: gateway.repository,
    storage: options.storage,
  });

  function view({ customerId, isEmpty }: DemoRequestContext): CardControls | null {
    const maskedNumber = maskedNumbers[customerId];
    if (isEmpty || !maskedNumber) return null;
    return { maskedNumber, ...defaults(), ...store.read()[customerId] };
  }

  /** Changes only the named settings of the signed-in customer's own card. */
  const change = (session: DemoSession | null, patch: Partial<CardSettings>) =>
    gateway.run(session, (context) => {
      const current = view(context);
      if (!current) return null;
      const { frozen, onlinePurchases, monthlyLimitMinor } = { ...current, ...patch };
      store.write({ ...store.read(), [context.customerId]: { frozen, onlinePurchases, monthlyLimitMinor } });
      return view(context);
    });

  return {
    repository: gateway.repository,
    getCardControls: (session) => gateway.run(session, view),
    setFrozen: (session, frozen) => change(session, { frozen }),
    setOnlinePurchases: (session, enabled) => change(session, { onlinePurchases: enabled }),
    setMonthlyLimit: async (session, limitMinor) => {
      if (!isLimit(limitMinor)) throw new CardControlsValidationError('The monthly limit must be above zero.');
      return change(session, { monthlyLimitMinor: limitMinor });
    },
    failNext: gateway.failNext,
  };
}

// Created on import so that its reset hook exists before the page is first visited.
const sharedAdapter = createCardControlsAdapter();

export function getCardControlsAdapter(): CardControlsAdapter {
  return sharedAdapter;
}
