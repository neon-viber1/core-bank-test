import { parseEuroAmount } from '../demo-pages/amount.ts';
import { createDemoGateway, type DemoGatewayOptions, type DemoRequestContext } from '../demo-pages/gateway.ts';
import { createDemoStore } from '../demo-pages/storage.ts';
import type { DemoSession, MockRepository } from '../repository/index.ts';

export const goalNameMaxLength = 60;

export type SavingsGoal = {
  id: string;
  customerId: string;
  name: string;
  targetMinor: number;
  savedMinor: number;
  /** UTC calendar day, YYYY-MM-DD. */
  targetDate: string;
  /** Ids of the submissions already applied to this goal, including the one that created it. */
  requestIds: string[];
};

export type SavingsGoalView = Omit<SavingsGoal, 'customerId' | 'requestIds'> & {
  /** Never negative. */
  remainingMinor: number;
  /** Whole percent, rounded down so that 100 means the target is met; may exceed 100. */
  percent: number;
  isReached: boolean;
  dateStatus: 'upcoming' | 'today' | 'passed';
};

export type SavingsGoalList = {
  goals: SavingsGoalView[];
  /** True under the Empty data scenario, where changes are not offered. */
  isEmptyScenario: boolean;
  /** Today as a UTC calendar day. */
  today: string;
};

export type NewGoalInput = { name: string; target: string; targetDate: string };
export type GoalField = keyof NewGoalInput;
export type GoalFieldErrors = Partial<Record<GoalField | 'amount' | 'form', string>>;

export class SavingsGoalValidationError extends Error {
  readonly errors: GoalFieldErrors;

  constructor(errors: GoalFieldErrors) {
    super(Object.values(errors).join(' '));
    this.name = 'SavingsGoalValidationError';
    this.errors = errors;
  }
}

const amountMessage = 'Enter an amount above zero in euros, such as 25 or 25.50, without commas.';

function isCalendarDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === text;
}

export function validateNewGoal(input: NewGoalInput, now: string): GoalFieldErrors {
  const errors: GoalFieldErrors = {};
  const name = input.name.trim();
  if (!name) errors.name = 'Enter a name for the goal.';
  else if (name.length > goalNameMaxLength) errors.name = `Use ${goalNameMaxLength} characters or fewer.`;
  if (parseEuroAmount(input.target) === null) errors.target = amountMessage;
  if (!isCalendarDay(input.targetDate)) errors.targetDate = 'Enter a complete target date.';
  else if (input.targetDate <= now.slice(0, 10)) errors.targetDate = 'Choose a target date after today.';
  return errors;
}

export function validateSavedAmount(amount: string, savedMinor: number): string | null {
  const minor = parseEuroAmount(amount);
  if (minor === null) return amountMessage;
  return Number.isSafeInteger(savedMinor + minor) ? null : 'This amount is too large to add to the saved total.';
}

const seedGoals = (): SavingsGoal[] => [
  {
    id: 'goal-ray-holiday',
    customerId: 'customer-ray-01',
    name: 'Summer holiday',
    targetMinor: 150_000,
    savedMinor: 45_000,
    targetDate: '2026-07-01',
    requestIds: [],
  },
  {
    id: 'goal-ray-bike',
    customerId: 'customer-ray-01',
    name: 'Winter bike',
    targetMinor: 60_000,
    savedMinor: 20_000,
    targetDate: '2025-12-31',
    requestIds: [],
  },
];

function isGoalList(value: unknown): value is SavingsGoal[] {
  return Array.isArray(value) && value.every((item: unknown) => {
    if (typeof item !== 'object' || item === null) return false;
    const goal = item as Partial<SavingsGoal>;
    return (
      typeof goal.id === 'string' &&
      typeof goal.customerId === 'string' &&
      typeof goal.name === 'string' &&
      Number.isSafeInteger(goal.targetMinor) && goal.targetMinor! > 0 &&
      Number.isSafeInteger(goal.savedMinor) && goal.savedMinor! >= 0 &&
      typeof goal.targetDate === 'string' && isCalendarDay(goal.targetDate) &&
      Array.isArray(goal.requestIds)
    );
  });
}

function toView({ id, name, targetMinor, savedMinor, targetDate }: SavingsGoal, today: string): SavingsGoalView {
  return {
    id,
    name,
    targetMinor,
    savedMinor,
    targetDate,
    remainingMinor: Math.max(0, targetMinor - savedMinor),
    percent: Number((BigInt(savedMinor) * 100n) / BigInt(targetMinor)),
    isReached: savedMinor >= targetMinor,
    dateStatus: targetDate > today ? 'upcoming' : targetDate === today ? 'today' : 'passed',
  };
}

export type SavingsGoalsAdapter = {
  repository: MockRepository;
  listGoals: (session: DemoSession | null) => Promise<SavingsGoalList>;
  /** A repeated `requestId` returns the goal already created instead of adding another. */
  createGoal: (session: DemoSession | null, input: NewGoalInput, requestId: string) => Promise<SavingsGoalView>;
  /** Records money the customer says they set aside. No account or ledger is touched. */
  recordSaved: (session: DemoSession | null, goalId: string, amount: string, requestId: string) => Promise<SavingsGoalView>;
  failNext: (count?: number) => void;
};

export type SavingsGoalsAdapterOptions = DemoGatewayOptions & { storage?: Storage };

export function createSavingsGoalsAdapter(options: SavingsGoalsAdapterOptions = {}): SavingsGoalsAdapter {
  const gateway = createDemoGateway(options);
  const store = createDemoStore<SavingsGoal[]>({
    key: 'core-bank.savings-goals',
    seed: seedGoals,
    isValid: isGoalList,
    repository: gateway.repository,
    storage: options.storage,
  });

  function refuseUnderEmptyData({ isEmpty }: DemoRequestContext): void {
    if (isEmpty) throw new SavingsGoalValidationError({ form: 'Changes are unavailable in the Empty data scenario.' });
  }

  return {
    repository: gateway.repository,
    failNext: gateway.failNext,
    listGoals: (session) =>
      gateway.run(session, ({ customerId, isEmpty, now }) => {
        const today = now.slice(0, 10);
        const goals = isEmpty ? [] : store.read().filter((goal) => goal.customerId === customerId);
        return { goals: goals.map((goal) => toView(goal, today)), isEmptyScenario: isEmpty, today };
      }),
    createGoal: (session, input, requestId) =>
      gateway.run(session, (context) => {
        refuseUnderEmptyData(context);
        const { customerId, now } = context;
        const today = now.slice(0, 10);
        const goals = store.read();
        const repeated = goals.find((goal) => goal.customerId === customerId && goal.requestIds[0] === requestId);
        if (repeated) return toView(repeated, today);
        const errors = validateNewGoal(input, now);
        if (Object.keys(errors).length > 0) throw new SavingsGoalValidationError(errors);
        const goal: SavingsGoal = {
          id: `goal-${requestId}`,
          customerId,
          name: input.name.trim(),
          targetMinor: parseEuroAmount(input.target)!,
          savedMinor: 0,
          targetDate: input.targetDate,
          requestIds: [requestId],
        };
        store.write([...goals, goal]);
        return toView(goal, today);
      }),
    recordSaved: (session, goalId, amount, requestId) =>
      gateway.run(session, (context) => {
        refuseUnderEmptyData(context);
        const today = context.now.slice(0, 10);
        const goals = store.read();
        const goal = goals.find((item) => item.id === goalId && item.customerId === context.customerId);
        // Unknown and foreign ids get the same answer so that ids cannot be probed.
        if (!goal) throw new SavingsGoalValidationError({ form: 'That savings goal is not available.' });
        if (goal.requestIds.includes(requestId)) return toView(goal, today);
        const error = validateSavedAmount(amount, goal.savedMinor);
        if (error) throw new SavingsGoalValidationError({ amount: error });
        const updated = {
          ...goal,
          savedMinor: goal.savedMinor + parseEuroAmount(amount)!,
          requestIds: [...goal.requestIds, requestId],
        };
        store.write(goals.map((item) => (item === goal ? updated : item)));
        return toView(updated, today);
      }),
  };
}

// Created on import so that the store's reset hook exists before the page is first opened.
const sharedAdapter = createSavingsGoalsAdapter();

export function getSavingsGoalsAdapter(): SavingsGoalsAdapter {
  return sharedAdapter;
}
