import { beforeEach, afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { createDemoAuthAdapter, type DemoAuthAdapter, type DemoSession } from "../../mocks/auth";
import { guardRoute } from "./guard";
import { mountLoginPage } from "./login-page";
import { buildLoginUrl, readReturnTo, sanitizeReturnTo } from "./redirect";
import { mountSessionExpired, signOutAndClear } from "./session-notices";
import { SessionStore } from "./session-store";

const MIN = 60_000;
let clock = 1_000_000;
const now = () => clock;
let adapter: DemoAuthAdapter;
let store: SessionStore;

beforeEach(() => {
  clock = 1_000_000;
  adapter = createDemoAuthAdapter({ now, generateCode: () => "123456" });
  store = new SessionStore(adapter);
});

function login(identityId = "demo-customer-ray-penber") {
  const c = adapter.beginLogin(identityId);
  const s = adapter.verifyCode(identityId, c.challengeId, c.demoCodeHint);
  store.setSession(s);
  return s;
}

describe("sanitizeReturnTo", () => {
  it.each([
    ["#/accounts", "/"],
    ["//evil.test", "/"],
    ["/\\evil.test", "/"],
    ["/%2F%2Fevil.test", "/"],
    ["https://evil.test", "/"],
    ["https%3A%2F%2Fevil.test", "/"],
    ["javascript:alert(1)", "/"],
    ["/sign-in", "/"],
    ["/sign-in?returnTo=/x", "/"],
    ["/accounts/../sign-in/", "/"],
    ["/.%2f/example.test", "/"],
    ["/a\nb", "/"],
    ["/%E0%A4%A", "/"],
    ["", "/"],
    [undefined, "/"],
    ["/accounts?filter=pending", "/accounts?filter=pending"],
    ["/accounts/acct-checking-01#top", "/accounts/acct-checking-01#top"],
  ])("%s -> %s", (input, expected) => {
    expect(sanitizeReturnTo(input)).toBe(expected);
  });

  it("round-trips through the login URL", () => {
    const url = buildLoginUrl("/payments?x=1&y=2");
    expect(readReturnTo(url)).toBe("/payments?x=1&y=2");
    expect(buildLoginUrl("//evil.test")).toBe("/sign-in");
    expect(readReturnTo("/sign-in?returnTo=%2F%2Fevil.test")).toBe("/");
  });
});

describe("session store and guard", () => {
  it("allows a valid session and redirects without one", () => {
    expect(guardRoute("/accounts", store)).toMatchObject({ status: "redirect", reason: "missing", to: "/sign-in?returnTo=%2Faccounts" });
    login();
    expect(guardRoute("/accounts", store).status).toBe("allowed");
  });

  it("redirects an expired session at +30 minutes and prunes it", () => {
    const s = login();
    clock += 30 * MIN - 1;
    expect(guardRoute("/accounts", store).status).toBe("allowed");
    clock += 1;
    expect(guardRoute("/accounts", store)).toMatchObject({ status: "redirect", reason: "expired" });
    expect(store.currentSessionId).toBeUndefined();
    expect(adapter.getSession(s.sessionId)).toBeNull();
  });

  it("redirects after sign-out and tolerates repeated sign-out", () => {
    login();
    store.signOut();
    expect(() => store.signOut()).not.toThrow();
    expect(guardRoute("/payments", store)).toMatchObject({ status: "redirect", reason: "missing" });
  });

  it("denies a customer on operations routes and only ends its own session", () => {
    login();
    expect(guardRoute("/operations", store, "operations").status).toBe("denied");
    const other = new SessionStore(adapter);
    const c = adapter.beginLogin("demo-operations");
    other.setSession(adapter.verifyCode("demo-operations", c.challengeId, c.demoCodeHint));
    expect(guardRoute("/operations", other, "operations").status).toBe("allowed");
    store.signOut();
    expect(other.getActiveSession()).toBeDefined();
  });
});

describe("login page", () => {
  let container: HTMLElement;
  let onSignedIn: Mock<(s: DemoSession, to: string) => void>;
  let unmount: () => void;
  const q = <T extends HTMLElement>(s: string) => container.querySelector<T>(s)!;

  async function flush() {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  }
  async function pickAccount() {
    q<HTMLFormElement>("#auth-identity-form").requestSubmit();
    await flush();
  }
  async function submit(code: string) {
    q<HTMLInputElement>("#auth-code").value = code;
    q<HTMLFormElement>("#auth-code-form").requestSubmit();
    await flush();
  }
  function mount(returnTo?: string) {
    unmount = mountLoginPage(container, { adapter, now, onSignedIn, ...(returnTo ? { returnTo } : {}) });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement("div");
    document.body.append(container);
    onSignedIn = vi.fn((s: DemoSession) => store.setSession(s));
  });
  afterEach(() => {
    unmount();
    container.remove();
    vi.useRealTimers();
  });

  it("shows the Simulation label, demo identities and code hint", async () => {
    mount();
    expect(container.textContent).toContain("Simulation");
    expect(q<HTMLSelectElement>("#auth-identity").options.length).toBe(adapter.listDemoIdentities().length);
    expect(container.querySelector("label[for=auth-identity]")?.textContent).toBe("Demo account");
    await pickAccount();
    expect(q("#auth-hint").textContent).toContain("123456");
    const input = q<HTMLInputElement>("#auth-code");
    expect(input.getAttribute("inputmode")).toBe("numeric");
    expect(input.getAttribute("autocomplete")).toBe("one-time-code");
    expect(input.maxLength).toBe(6);
  });

  it("signs in with the right code and passes the deep link", async () => {
    mount("/accounts/acct-checking-01");
    await pickAccount();
    await submit("123456");
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(onSignedIn.mock.calls[0]![1]).toBe("/accounts/acct-checking-01");
    expect(guardRoute("/accounts", store).status).toBe("allowed");
  });

  it("falls back to / for a hostile returnTo", async () => {
    mount("//evil.test");
    await pickAccount();
    await submit("123456");
    expect(onSignedIn.mock.calls[0]![1]).toBe("/");
  });

  it("shows remaining attempts in an alert, keeps focus, then locks", async () => {
    mount();
    await pickAccount();
    await submit("000000");
    expect(q("#auth-error").getAttribute("role")).toBe("alert");
    expect(q("#auth-error").textContent).toContain("2 attempts remaining");
    expect(document.activeElement).toBe(q("#auth-code"));
    await submit("000000");
    expect(q("#auth-error").textContent).toContain("1 attempts remaining");
    await submit("000000");
    expect(q("#auth-error").textContent).toMatch(/locked.*Resend/);
    await submit("123456");
    expect(onSignedIn).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(q("#auth-code"));
  });

  it("reports an expired code at +5 minutes and points to resend", async () => {
    mount();
    await pickAccount();
    clock += 5 * MIN;
    await submit("123456");
    expect(q("#auth-error").textContent).toMatch(/expired.*Resend/);
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it("blocks resend for 30 seconds, then replaces the old code", async () => {
    const codes = ["111111", "222222"];
    adapter = createDemoAuthAdapter({ now, generateCode: () => codes.shift()! });
    mount();
    await pickAccount();
    const resend = q<HTMLButtonElement>("#auth-resend");
    expect(resend.disabled).toBe(true);
    expect(q("#auth-cooldown").getAttribute("role")).toBe("status");
    expect(q("#auth-cooldown").textContent).toContain("30 seconds");
    clock += 29_000;
    vi.advanceTimersByTime(1000);
    expect(resend.disabled).toBe(true);
    expect(q("#auth-cooldown").textContent).toContain("1 seconds");
    clock += 1000;
    vi.advanceTimersByTime(1000);
    expect(resend.disabled).toBe(false);
    resend.click();
    await flush();
    expect(q("#auth-hint").textContent).toContain("222222");
    await submit("111111");
    expect(onSignedIn).not.toHaveBeenCalled();
    await submit("222222");
    expect(onSignedIn).toHaveBeenCalledTimes(1);
  });

  it("shows the adapter's cooldown rejection without creating a code", async () => {
    let generated = 0;
    adapter = createDemoAuthAdapter({ now, generateCode: () => { generated += 1; return "123456"; } });
    mount();
    await pickAccount();
    expect(generated).toBe(1);
    const resendSpy = vi.spyOn(adapter, "resendCode");
    const resend = q<HTMLButtonElement>("#auth-resend");
    resend.disabled = false; // adapter stays authoritative even if the button is forced on
    resend.click();
    await flush();
    expect(resendSpy).toHaveBeenCalledTimes(1);
    expect(q("#auth-error").textContent).toMatch(/cooldown/);
    expect(generated).toBe(1);
  });

  it("refuses resend for a consumed challenge and creates no new code", async () => {
    let generated = 0;
    adapter = createDemoAuthAdapter({ now, generateCode: () => { generated += 1; return "123456"; } });
    const begin = vi.spyOn(adapter, "beginLogin");
    mount();
    await pickAccount();
    const challenge = begin.mock.results[0]!.value as ReturnType<DemoAuthAdapter["beginLogin"]>;
    // The code is consumed out of band (for example in another tab); the page is not told.
    adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint);
    clock += 31_000;
    vi.advanceTimersByTime(1000);
    const resend = q<HTMLButtonElement>("#auth-resend");
    expect(resend.disabled).toBe(false);
    const resendSpy = vi.spyOn(adapter, "resendCode");
    resend.click();
    await flush();
    expect(resendSpy).toHaveBeenCalledTimes(1);
    expect(q("#auth-error").textContent).toMatch(/already used/);
    expect(generated).toBe(1);
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it("creates one session on a double submit", async () => {
    mount();
    await pickAccount();
    const verify = vi.spyOn(adapter, "verifyCode");
    q<HTMLInputElement>("#auth-code").value = "123456";
    const form = q<HTMLFormElement>("#auth-code-form");
    form.requestSubmit();
    form.requestSubmit();
    await flush();
    expect(verify).toHaveBeenCalledTimes(1);
    expect(onSignedIn).toHaveBeenCalledTimes(1);
  });
});

describe("sign-out and expiry screens", () => {
  it("clears protected content and sends later requests to sign-in with returnTo", () => {
    login();
    const protectedArea = document.createElement("div");
    protectedArea.innerHTML = "<p>Balance €10.00</p>";
    expect(signOutAndClear(store, protectedArea)).toBe("You have signed out.");
    expect(protectedArea.childElementCount).toBe(0);
    expect(() => signOutAndClear(store, protectedArea)).not.toThrow();
    expect(guardRoute("/accounts/acct-savings-01", store)).toMatchObject({
      status: "redirect",
      to: "/sign-in?returnTo=%2Faccounts%2Facct-savings-01",
    });
  });

  it("shows the expiry screen with focus on the heading and preserves the path", () => {
    login();
    clock += 30 * MIN;
    const result = guardRoute("/payments", store);
    expect(result).toMatchObject({ status: "redirect", reason: "expired" });
    const container = document.createElement("div");
    document.body.append(container);
    const again = vi.fn();
    const unmount = mountSessionExpired(container, { returnTo: readReturnTo((result as { to: string }).to), onSignInAgain: again });
    const heading = container.querySelector("h1")!;
    expect(heading.textContent).toBe("Your demo session has expired");
    expect(document.activeElement).toBe(heading);
    container.querySelector<HTMLButtonElement>("button")!.click();
    expect(again).toHaveBeenCalledWith("/payments");
    unmount();
    container.remove();
  });
});
