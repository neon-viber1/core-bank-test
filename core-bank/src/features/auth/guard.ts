import { AuthError, type DemoRole, type DemoSession } from "../../mocks/auth";
import { createAuthorizationContract } from "../../auth/authorization";
import { buildLoginUrl } from "./redirect";
import type { SessionStore } from "./session-store";

export type GuardResult =
  | { readonly status: "allowed"; readonly session: DemoSession }
  | { readonly status: "redirect"; readonly to: string; readonly reason: "missing" | "expired" }
  | { readonly status: "denied" };

/** Run on every protected navigation or guarded action. */
export function guardRoute(path: string, store: SessionStore, role?: DemoRole): GuardResult {
  const required = store.requireSession(path);
  if (!required.ok) return { status: "redirect", to: required.redirectTo, reason: required.reason };
  try {
    const session = store.adapter.authorize(required.session.sessionId, role === undefined ? {} : { role });
    // Central contract: the same role rules apply to deep links as to mock adapters. The adapter
    // already evaluated expiry on its own clock, so the contract is evaluated just before expiry.
    const contract = createAuthorizationContract(
      () => ({ ...session, expiresAt: new Date(session.expiresAt).toISOString() }),
      () => new Date(session.expiresAt - 1),
    );
    const check = role === "operations" ? contract.requireOperations() : role === "customer" ? contract.requireCustomer() : contract.requireSession();
    if (check.status === 403) return { status: "denied" };
    if (check.status === 401) {
      store.signOut();
      return { status: "redirect", to: buildLoginUrl(path), reason: "expired" };
    }
    return { status: "allowed", session };
  } catch (error) {
    if (error instanceof AuthError && error.code === "forbidden") return { status: "denied" };
    if (error instanceof AuthError) {
      store.signOut();
      return { status: "redirect", to: buildLoginUrl(path), reason: "expired" };
    }
    throw error;
  }
}
