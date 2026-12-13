import { sanitizeReturnTo } from "./redirect";
import type { SessionStore } from "./session-store";

export const SIGNED_OUT_NOTICE = "You have signed out.";

export interface ExpiredScreenOptions {
  readonly returnTo: string;
  readonly onSignInAgain: (returnTo: string) => void;
}

export function mountSessionExpired(container: HTMLElement, options: ExpiredScreenOptions): () => void {
  const returnTo = sanitizeReturnTo(options.returnTo);
  container.innerHTML = `
    <section class="auth-card" aria-labelledby="auth-expired-title">
      <p class="auth-simulation">Simulation</p>
      <h1 id="auth-expired-title" tabindex="-1">Your demo session has expired</h1>
      <p>For your security the simulated session ended. Sign in again to continue where you left off.</p>
      <button type="button" class="auth-primary" id="auth-signin-again">Sign in again</button>
    </section>`;
  const button = container.querySelector<HTMLButtonElement>("#auth-signin-again")!;
  const onClick = () => options.onSignInAgain(returnTo);
  button.addEventListener("click", onClick);
  container.querySelector<HTMLElement>("#auth-expired-title")!.focus();
  return () => {
    button.removeEventListener("click", onClick);
    container.replaceChildren();
  };
}

/**
 * Ends this session, clears client state and removes protected content from
 * the container. Repeating it (for example from a stale tab) does not throw.
 */
export function signOutAndClear(store: SessionStore, protectedContainer?: HTMLElement): string {
  store.signOut();
  protectedContainer?.replaceChildren();
  return SIGNED_OUT_NOTICE;
}
