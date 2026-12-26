import { useCallback, useEffect, useRef, useState } from 'react';
import App from '../App.tsx';
import { createDemoAuthAdapter, type DemoSession } from '../mocks/auth.ts';
import { guardRoute } from '../features/auth/guard.ts';
import { mountLoginPage } from '../features/auth/login-page.ts';
import { buildLoginUrl, LOGIN_ROUTE, readReturnTo, sanitizeReturnTo } from '../features/auth/redirect.ts';
import { mountSessionExpired, SIGNED_OUT_NOTICE } from '../features/auth/session-notices.ts';
import { SessionStore } from '../features/auth/session-store.ts';
import { signOutDemoCustomer } from '../features/demo-pages/session.ts';
import { clearSpendingSession } from '../features/spending/SpendingPage.tsx';
import { getRepository } from '../mocks/repository/index.ts';
import { getSharedState } from '../mocks/simulation/state.ts';
import '../features/auth/auth.css';

const store = new SessionStore(createDemoAuthAdapter());
type Screen = 'login' | 'portal' | 'expired';
const currentPath = () => `${location.pathname}${location.search}${location.hash}`;
const isLoginPath = () => location.pathname === LOGIN_ROUTE || location.pathname === `${LOGIN_ROUTE}/`;

export function PortalAuth() {
  const [screen, setScreen] = useState<Screen>(() => isLoginPath() ? 'login' : 'portal');
  const [session, setSession] = useState<DemoSession | undefined>(() => store.getActiveSession());
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const ending = useRef(false);
  const target = useRef(isLoginPath() ? readReturnTo(currentPath()) : sanitizeReturnTo(currentPath()));

  const endSession = useCallback((reason: 'expired' | 'signed-out') => {
    if (ending.current) return;
    ending.current = true;
    store.signOut();
    signOutDemoCustomer();
    clearSpendingSession();
    delete document.documentElement.dataset.portalRole;
    window.dispatchEvent(new Event('portal-auth-change'));
    setSession(undefined);
    setNotice(reason === 'signed-out' ? SIGNED_OUT_NOTICE : '');
    target.current = reason === 'signed-out' ? '/' : sanitizeReturnTo(currentPath());
    history.replaceState(null, '', buildLoginUrl(target.current));
    setScreen(reason === 'expired' ? 'expired' : 'login');
  }, []);

  useEffect(() => {
    if (screen !== 'portal') return;
    const result = guardRoute(currentPath(), store);
    if (result.status !== 'allowed') {
      if (result.status === 'redirect' && result.reason === 'expired') endSession('expired');
      else {
        signOutDemoCustomer();
        clearSpendingSession();
        history.replaceState(null, '', buildLoginUrl(target.current));
        setScreen('login');
      }
      return;
    }
    const check = () => {
      if (guardRoute(currentPath(), store).status !== 'allowed') {
        endSession('expired');
      }
    };
    const timer = window.setTimeout(check, Math.max(0, result.session.expiresAt - Date.now()));
    const invalidators = getSharedState(getRepository()).invalidators;
    const onReset = () => endSession('expired');
    invalidators.add(onReset);
    window.addEventListener('focus', check);
    window.addEventListener('hashchange', check);
    return () => { window.clearTimeout(timer); invalidators.delete(onReset); window.removeEventListener('focus', check); window.removeEventListener('hashchange', check); };
  }, [screen, session, endSession]);

  useEffect(() => {
    if (!root.current || screen === 'portal') return;
    if (screen === 'expired') return mountSessionExpired(root.current, {
      returnTo: target.current,
      onSignInAgain: () => setScreen('login'),
    });
    return mountLoginPage(root.current, {
      adapter: store.adapter, returnTo: target.current, notice,
      onSignedIn: (next, returnTo) => {
        signOutDemoCustomer();
        clearSpendingSession();
        store.setSession(next);
        ending.current = false;
        document.documentElement.dataset.portalRole = next.role;
        window.dispatchEvent(new Event('portal-auth-change'));
        setSession(next);
        history.replaceState(null, '', returnTo);
        setScreen('portal');
      },
    });
  }, [screen, notice]);

  if (screen === 'portal' && session) {
    const identity = store.adapter.listDemoIdentities().find(({ id }) => id === session.customerId);
    return <App authName={identity?.displayName.split(' (')[0]} authRole={session.role} onSignOut={() => endSession('signed-out')} />;
  }
  return <main className="auth-root" ref={root} />;
}
