export type MockRailOutcome = 'success' | 'failure' | 'timeout';

export type TransferRailSubmission = {
  reference: string;
  sourceAccountId: string;
  beneficiaryId: string;
  amountMinor: number;
};

export type TransferRailResult =
  | { outcome: 'success' }
  | { outcome: 'failure'; reason: string }
  | { outcome: 'timeout' };

export type MockTransferRail = {
  submit: (submission: TransferRailSubmission) => Promise<TransferRailResult>;
  getSubmissionCount: () => number;
};

export function createMockTransferRail(
  outcome: MockRailOutcome = 'success',
): MockTransferRail {
  let submissionCount = 0;

  return {
    submit: async () => {
      submissionCount += 1;
      if (outcome === 'failure') {
        return { outcome, reason: 'The simulated rail declined the transfer.' };
      }
      return { outcome };
    },
    getSubmissionCount: () => submissionCount,
  };
}
