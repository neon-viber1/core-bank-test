import { AuthError, type DemoRole, type DemoSession } from "../../mocks/auth";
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
