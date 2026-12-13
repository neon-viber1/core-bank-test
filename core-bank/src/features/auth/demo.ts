import { createDemoAuthAdapter } from "../../mocks/auth";
import { guardRoute } from "./guard";
import { mountLoginPage } from "./login-page";
import { readReturnTo } from "./redirect";
import { mountSessionExpired, signOutAndClear } from "./session-notices";
import { SessionStore } from "./session-store";

// Standalone harness for the sign-in screens. The app shell does not mount them yet.
const root = document.getElementById("auth-root")!;
let offsetMs = 0;
const now = () => Date.now() + offsetMs;
const store = new SessionStore(createDemoAuthAdapter({ now }));
(window as unknown as { __advance: (ms: number) => void }).__advance = (ms) => { offsetMs += ms; };

let unmount: () => void = () => {};
function show(mount: (el: HTMLElement) => () => void) {
  unmount();
  root.replaceChildren();
  unmount = mount(root);
}

function showLogin(returnTo: string, notice?: string) {
  show((el) => mountLoginPage(el, {
    adapter: store.adapter, now, returnTo, ...(notice ? { notice } : {}),
    onSignedIn: (session, target) => { store.setSession(session); showProtected(target); },
  }));
}

function showProtected(path: string) {
  const result = guardRoute(path, store);
  if (result.status === "redirect") {
    if (result.reason === "expired") {
      show((el) => mountSessionExpired(el, { returnTo: path, onSignInAgain: (to) => showLogin(to) }));
    } else showLogin(readReturnTo(result.to));
    return;
  }
  show((el) => {
    el.innerHTML = `<section class="auth-card"><h1 id="protected-title" tabindex="-1">Protected page</h1><p>Path: <code>${path.replace(/[<&>"]/g, "")}</code></p><button type="button" class="auth-secondary" id="check">Check session</button><button type="button" class="auth-primary" id="signout">Sign out</button></section>`;
    el.querySelector<HTMLElement>("#protected-title")!.focus();
    el.querySelector("#check")!.addEventListener("click", () => showProtected(path));
    el.querySelector("#signout")!.addEventListener("click", () => {
      signOutAndClear(store, el);
      showLogin("/", "You have signed out.");
    });
    return () => {};
  });
}

showProtected(new URLSearchParams(location.search).get("path") ?? "/accounts");
