import type { DemoAuthAdapter, DemoSession } from "../../mocks/auth";
import { buildLoginUrl } from "./redirect";

export type SessionRequirement =
  | { readonly ok: true; readonly session: DemoSession }
  | { readonly ok: false; readonly reason: "missing" | "expired"; readonly redirectTo: string };

/**
 * The single owner of the client-side session id. Consumers: the login success
 * path (setSession), sign-out (signOut), the expiry handler (getActiveSession /
 * requireSession clear an expired id) and the protected route guard.
 */
export class SessionStore {
  private sessionId: string | undefined;

  constructor(readonly adapter: DemoAuthAdapter) {}

  setSession(session: DemoSession): void {
    this.sessionId = session.sessionId;
  }

  get currentSessionId(): string | undefined {
    return this.sessionId;
  }

  getActiveSession(): DemoSession | undefined {
    if (this.sessionId === undefined) return undefined;
    const session = this.adapter.getSession(this.sessionId);
    if (!session) {
      this.sessionId = undefined;
      return undefined;
    }
    return session;
  }

  requireSession(path: string): SessionRequirement {
    const hadSession = this.sessionId !== undefined;
    const session = this.getActiveSession();
    if (session) return { ok: true, session };
    return { ok: false, reason: hadSession ? "expired" : "missing", redirectTo: buildLoginUrl(path) };
  }

  /** Ends only this session. Safe to repeat or to call with no session. */
  signOut(): void {
    const id = this.sessionId;
    this.sessionId = undefined;
    if (id !== undefined) this.adapter.signOut(id);
  }
}
