import { AuthError, type DemoAuthAdapter, type DemoSession, type LoginChallenge } from "../../mocks/auth";
import { sanitizeReturnTo } from "./redirect";

export interface LoginPageOptions {
  readonly adapter: DemoAuthAdapter;
  readonly onSignedIn: (session: DemoSession, returnTo: string) => void;
  readonly returnTo?: string | null;
  readonly notice?: string;
  /** Clock shared with the adapter; defaults to Date.now. */
  readonly now?: () => number;
}

const MAX_ATTEMPTS = 3;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function mountLoginPage(container: HTMLElement, options: LoginPageOptions): () => void {
  const { adapter, onSignedIn } = options;
  const now = options.now ?? Date.now;
  const returnTo = sanitizeReturnTo(options.returnTo);
  let challenge: LoginChallenge | undefined;
  let wrongAttempts = 0;
  let resent = false;
  let busy = false;
  let done = false;

  const identities = adapter.listDemoIdentities();
  container.innerHTML = `
    <section class="auth-card" aria-labelledby="auth-title">
      <p class="auth-simulation">Simulation</p>
      <h1 id="auth-title" tabindex="-1">Sign in</h1>
      <p>Simulation only. Pick a synthetic demo account; no real credentials are used.</p>
      <div id="auth-notice" role="status"></div>
      <form id="auth-identity-form" novalidate>
        <label for="auth-identity">Demo account</label>
        <select id="auth-identity" name="identity" aria-describedby="auth-identity-description">
          ${identities.map((i) => `<option value="${escapeHtml(i.id)}">${escapeHtml(i.name)}</option>`).join("")}
        </select>
        <p id="auth-identity-description" class="auth-identity-description"></p>
        <button type="submit" class="auth-primary" id="auth-send">Send demo code</button>
      </form>
      <form id="auth-code-form" hidden novalidate>
        <p id="auth-hint" class="auth-hint"></p>
        <label for="auth-code">Six-digit demo code</label>
        <input id="auth-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-describedby="auth-hint auth-error" />
        <div id="auth-error" role="alert"></div>
        <button type="submit" class="auth-primary" id="auth-submit">Verify and sign in</button>
        <button type="button" class="auth-secondary" id="auth-resend">Resend code</button>
        <p id="auth-cooldown" role="status"></p>
      </form>
    </section>`;

  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel)!;
  const identityForm = $<HTMLFormElement>("#auth-identity-form");
  const codeForm = $<HTMLFormElement>("#auth-code-form");
  const select = $<HTMLSelectElement>("#auth-identity");
  const identityDescription = $<HTMLElement>("#auth-identity-description");
  const codeInput = $<HTMLInputElement>("#auth-code");
  const errorBox = $<HTMLElement>("#auth-error");
  const submitBtn = $<HTMLButtonElement>("#auth-submit");
  const sendBtn = $<HTMLButtonElement>("#auth-send");
  const resendBtn = $<HTMLButtonElement>("#auth-resend");
  const cooldownBox = $<HTMLElement>("#auth-cooldown");
  $<HTMLElement>("#auth-notice").textContent = options.notice ?? "";

  const updateIdentityDescription = () => {
    identityDescription.textContent = identities.find(({ id }) => id === select.value)?.description ?? "";
  };
  updateIdentityDescription();

  const showError = (message: string) => {
    errorBox.textContent = message;
    codeInput.focus();
  };

  const refreshCooldown = () => {
    if (!challenge) return;
    const remaining = Math.max(0, Math.ceil((challenge.resendAvailableAt - now()) / 1000));
    resendBtn.disabled = remaining > 0 || busy || done;
    const availability = remaining > 0 ? `You can request a new code in ${remaining} seconds.` : "You can request a new code now.";
    cooldownBox.textContent = resent ? `A new code was sent. ${availability}` : availability;
  };

  const showChallenge = (next: LoginChallenge, isResend = false) => {
    challenge = next;
    resent = isResend;
    wrongAttempts = 0;
    codeForm.hidden = false;
    $<HTMLElement>("#auth-hint").textContent = `Simulation only: your demo code is ${next.demoCodeHint}.`;
    codeInput.value = "";
    errorBox.textContent = "";
    refreshCooldown();
    codeInput.focus();
  };

  const setBusy = (value: boolean) => {
    busy = value;
    submitBtn.disabled = value || done;
    sendBtn.disabled = value || done;
    refreshCooldown();
  };

  const messageFor = (error: AuthError): string => {
    switch (error.code) {
      case "invalid_code":
        wrongAttempts += 1;
        return `That code is incorrect. ${Math.max(0, MAX_ATTEMPTS - wrongAttempts)} attempts remaining.`;
      case "challenge_locked":
        return "This code is locked after three incorrect attempts. Use Resend code to get a new one.";
      case "challenge_expired":
        return "This code has expired. Use Resend code to get a new one.";
      case "resend_cooldown":
        return error.message;
      case "challenge_consumed":
        return "This code was already used. Choose your account and send a new code.";
      default:
        return error.message;
    }
  };

  const onSend = async (event: Event) => {
    event.preventDefault();
    if (busy || done) return;
    setBusy(true);
    try {
      await Promise.resolve();
      showChallenge(adapter.beginLogin(select.value));
    } catch (error) {
      if (!(error instanceof AuthError)) throw error;
      codeForm.hidden = false;
      showError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const onVerify = async (event: Event) => {
    event.preventDefault();
    if (busy || done || !challenge) return;
    setBusy(true);
    try {
      await Promise.resolve();
      const session = adapter.verifyCode(challenge.identityId, challenge.challengeId, codeInput.value.trim());
      done = true;
      errorBox.textContent = "";
      onSignedIn(session, returnTo);
    } catch (error) {
      if (!(error instanceof AuthError)) throw error;
      showError(messageFor(error));
    } finally {
      setBusy(false);
    }
  };

  const onResend = async () => {
    if (busy || done || !challenge) return;
    setBusy(true);
    try {
      await Promise.resolve();
      showChallenge(adapter.resendCode(challenge.identityId, challenge.challengeId), true);
    } catch (error) {
      if (!(error instanceof AuthError)) throw error;
      showError(messageFor(error));
    } finally {
      setBusy(false);
    }
  };

  identityForm.addEventListener("submit", onSend);
  select.addEventListener("change", updateIdentityDescription);
  codeForm.addEventListener("submit", onVerify);
  resendBtn.addEventListener("click", onResend);
  const timer = setInterval(refreshCooldown, 1000);
  $<HTMLElement>("#auth-title").focus();

  return () => {
    clearInterval(timer);
    identityForm.removeEventListener("submit", onSend);
    select.removeEventListener("change", updateIdentityDescription);
    codeForm.removeEventListener("submit", onVerify);
    resendBtn.removeEventListener("click", onResend);
    container.replaceChildren();
  };
}
