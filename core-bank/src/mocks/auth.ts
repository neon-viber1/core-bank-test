export type DemoRole = "customer" | "operations";

export interface DemoIdentity {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly displayName: string;
  readonly role: DemoRole;
}

export interface DemoSession {
  readonly sessionId: string;
  readonly customerId: string;
  readonly role: DemoRole;
  readonly expiresAt: number;
}

export interface LoginChallenge {
  readonly challengeId: string;
  readonly identityId: string;
  readonly expiresAt: number;
  readonly resendAvailableAt: number;
  readonly demoCodeHint: string;
}

export type AuthErrorCode =
  | "unknown_identity"
  | "challenge_unavailable"
  | "challenge_expired"
  | "challenge_locked"
  | "invalid_code"
  | "resend_cooldown"
  | "challenge_consumed"
  | "session_expired"
  | "session_unavailable"
  | "session_id_unavailable"
  | "forbidden";

export class AuthError extends Error {
  constructor(readonly code: AuthErrorCode, message: string) {
    super(message);
    this.name = "AuthError";
  }
}

export interface AuthAdapterOptions {
  readonly now?: () => number;
  readonly generateCode?: () => string;
}

export interface AuthorizationRequest {
  readonly customerId?: string;
  readonly role?: DemoRole;
}

interface ChallengeState {
  challengeId: string;
  identityId: string;
  code: string;
  expiresAt: number;
  resendAvailableAt: number;
  attempts: number;
  consumed: boolean;
}

const CODE_LIFETIME_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_WRONG_ATTEMPTS = 3;
const SESSION_LIFETIME_MS = 30 * 60 * 1000;

function demoIdentity(id: string, name: string, description: string, role: DemoRole): DemoIdentity {
  return Object.freeze({ id, name, description, displayName: `${name} (${description})`, role });
}

export const DEMO_IDENTITIES: readonly DemoIdentity[] = Object.freeze([
  demoIdentity("demo-customer-ray-penber", "Ray Penber", "DEMO USER — synthetic identity", "customer"),
  demoIdentity("demo-customer-morgan-vale", "Morgan Vale", "DEMO USER — synthetic identity", "customer"),
  demoIdentity("demo-operations", "Demo Operations", "SYNTHETIC STAFF IDENTITY", "operations"),
]);

let globalChallengeSequence = 0;

export class DemoAuthAdapter {
  private readonly now: () => number;
  private readonly generateCode: () => string;
  private readonly identities = new Map(DEMO_IDENTITIES.map((identity) => [identity.id, identity]));
  private readonly challenges = new Map<string, ChallengeState>();
  private readonly sessions = new Map<string, DemoSession>();
  private readonly lastCodes = new Map<string, string>();
  private fallbackCodeSequence = 246810;

  constructor(options: AuthAdapterOptions = {}) {
    this.now = options.now ?? Date.now;
    this.generateCode = options.generateCode ?? (() => {
      const code = String(this.fallbackCodeSequence % 1_000_000).padStart(6, "0");
      this.fallbackCodeSequence += 1;
      return code;
    });
  }

  listDemoIdentities(): readonly DemoIdentity[] {
    return DEMO_IDENTITIES;
  }

  beginLogin(identityId: string): LoginChallenge {
    const now = this.now();
    this.pruneExpiredSessions(now);
    this.requireIdentity(identityId);
    const challenge = this.createChallenge(identityId, now);
    this.challenges.set(identityId, challenge);
    return this.toPublicChallenge(challenge);
  }

  verifyCode(identityId: string, challengeId: string, submittedCode: string): DemoSession {
    const now = this.now();
    this.pruneExpiredSessions(now);
    this.requireIdentity(identityId);
    const challenge = this.getCurrentChallenge(identityId, challengeId);
    this.assertChallengeUsable(challenge, now);

    if (submittedCode !== challenge.code) {
      challenge.attempts += 1;
      if (challenge.attempts >= MAX_WRONG_ATTEMPTS) {
        throw new AuthError("challenge_locked", "The demo code challenge is locked after three incorrect attempts.");
      }
      throw new AuthError("invalid_code", "The demo code is incorrect.");
    }

    const identity = this.requireIdentity(identityId);
    const session: DemoSession = Object.freeze({
      sessionId: this.createSessionId(),
      customerId: identity.id,
      role: identity.role,
      expiresAt: now + SESSION_LIFETIME_MS,
    });
    this.sessions.set(session.sessionId, session);
    challenge.consumed = true;
    return session;
  }

  resendCode(identityId: string, challengeId: string): LoginChallenge {
    const now = this.now();
    this.pruneExpiredSessions(now);
    this.requireIdentity(identityId);
    const current = this.getCurrentChallenge(identityId, challengeId);
    if (current.consumed) {
      throw new AuthError("challenge_consumed", "A consumed demo code cannot be resent.");
    }
    if (now < current.resendAvailableAt) {
      throw new AuthError("resend_cooldown", "Wait until the 30-second resend cooldown ends.");
    }

    const replacement = this.createChallenge(identityId, now);
    this.challenges.set(identityId, replacement);
    return this.toPublicChallenge(replacement);
  }

  getSession(sessionId: string): DemoSession | null {
    const now = this.now();
    this.pruneExpiredSessions(now);
    const session = this.sessions.get(sessionId);
    return session ?? null;
  }

  signOut(sessionId: string): void {
    this.pruneExpiredSessions(this.now());
    this.sessions.delete(sessionId);
  }

  authorize(sessionId: string, request: AuthorizationRequest = {}): DemoSession {
    const session = this.getSession(sessionId);
    if (!session) {
      throw new AuthError("session_unavailable", "An active demo session is required.");
    }
    if (request.customerId !== undefined && session.customerId !== request.customerId) {
      throw new AuthError("forbidden", "This demo session cannot access another customer's resources.");
    }
    if (request.role !== undefined && session.role !== request.role) {
      throw new AuthError("forbidden", "This demo session does not have the required role.");
    }
    return session;
  }

  reset(): void {
    this.challenges.clear();
    this.sessions.clear();
  }

  private createChallenge(identityId: string, createdAt: number): ChallengeState {
    const code = this.createDistinctCode(this.lastCodes.get(identityId));
    this.lastCodes.set(identityId, code);
    return {
      challengeId: `demo-challenge-${++globalChallengeSequence}`,
      identityId,
      code,
      expiresAt: createdAt + CODE_LIFETIME_MS,
      resendAvailableAt: createdAt + RESEND_COOLDOWN_MS,
      attempts: 0,
      consumed: false,
    };
  }

  private createDistinctCode(previousCode?: string): string {
    const candidate = this.generateCode();
    if (!/^\d{6}$/.test(candidate)) {
      throw new AuthError("invalid_code", "The demo code generator must return six digits.");
    }
    if (candidate !== previousCode) return candidate;
    return String((Number(candidate) + 1) % 1_000_000).padStart(6, "0");
  }

  private createSessionId(): string {
    const cryptoApi = globalThis.crypto as Crypto | undefined;
    if (typeof cryptoApi?.getRandomValues !== "function") {
      throw new AuthError("session_id_unavailable", "Cryptographic randomness is unavailable for this demo session.");
    }

    let bytes: Uint8Array;
    try {
      bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    } catch {
      throw new AuthError("session_id_unavailable", "Cryptographic randomness is unavailable for this demo session.");
    }
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  private requireIdentity(identityId: string): DemoIdentity {
    const identity = this.identities.get(identityId);
    if (!identity) throw new AuthError("unknown_identity", "No synthetic demo identity matches this ID.");
    return identity;
  }

  private getCurrentChallenge(identityId: string, challengeId: string): ChallengeState {
    const challenge = this.challenges.get(identityId);
    if (!challenge || challenge.challengeId !== challengeId || challenge.identityId !== identityId) {
      throw new AuthError("challenge_unavailable", "This is not the current demo code challenge for this identity.");
    }
    return challenge;
  }

  private assertChallengeUsable(challenge: ChallengeState, now: number): void {
    if (challenge.consumed) {
      throw new AuthError("challenge_consumed", "This demo code has already been used.");
    }
    if (now >= challenge.expiresAt) {
      throw new AuthError("challenge_expired", "The demo code has expired.");
    }
    if (challenge.attempts >= MAX_WRONG_ATTEMPTS) {
      throw new AuthError("challenge_locked", "The demo code challenge is locked after three incorrect attempts.");
    }
  }

  private pruneExpiredSessions(now: number): void {
    for (const [sessionId, session] of this.sessions) {
      if (now >= session.expiresAt) this.sessions.delete(sessionId);
    }
  }

  private toPublicChallenge(challenge: ChallengeState): LoginChallenge {
    return Object.freeze({
      challengeId: challenge.challengeId,
      identityId: challenge.identityId,
      expiresAt: challenge.expiresAt,
      resendAvailableAt: challenge.resendAvailableAt,
      demoCodeHint: challenge.code,
    });
  }
}

export function createDemoAuthAdapter(options: AuthAdapterOptions = {}): DemoAuthAdapter {
  return new DemoAuthAdapter(options);
}
