import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as authService from '../services/authService';
import { setLastEmail } from '../lib/lastEmail';
import { updateSettings } from '../services/userService';
import { useI18n } from './I18nContext';
import { useToast } from './ToastContext';
import { SESSION_ENDED_EVENT, SIGNED_IN_STORAGE_KEY, hasSession as signedInHere } from '../services/http';
import { txApi } from '../services/api/authApi';
import { tx } from '../lib/i18n';
import { SESSION_IDLE_MS } from '../lib/constants';

// Last time this browser saw the user do something (shared by all tabs)
const ACTIVITY_KEY = 'clinicfinder_last_activity';
const readActivity = () => { try { return Number(localStorage.getItem(ACTIVITY_KEY)) || 0; } catch { return 0; } };
const writeActivity = (t = Date.now()) => { try { localStorage.setItem(ACTIVITY_KEY, String(t)); } catch { /* storage unavailable */ } };
const IDLE_MESSAGE = 'You were signed out after a day without activity. Please sign in again.';

const AuthCtx = createContext(null);

export const homeFor = (role) => ({ patient: '/patient', doctor: '/doctor', admin: '/admin' }[role] || '/login');

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const { lang, setLang } = useI18n();
  const toast = useToast();
  const langRef = useRef(lang);
  langRef.current = lang;

  /**
   * Keep the account's language and the device's language in step.
   * The language chosen on this device wins (and is saved to the account); a device that has never
   * chosen one adopts the account's saved language.
   */
  const syncLanguage = useCallback(async (u) => {
    if (!u) return u;
    let chosen = null;
    try { chosen = localStorage.getItem('clinicfinder_lang'); } catch { /* storage unavailable */ }
    if (!chosen && u.settings?.language) { setLang(u.settings.language); return u; }
    const current = chosen || langRef.current;
    if (u.settings?.language !== current) {
      try { return await updateSettings({ language: current }); } catch { return u; }
    }
    return u;
  }, [setLang]);

  // The server ended the session (a day without activity, signed in elsewhere, account suspended…):
  // any request answered 401/403 for that reason signs the website out, with the reason.
  // Registered before the first /auth/me below, so a stale token found at start-up is explained too.
  useEffect(() => {
    const onEnded = (e) => {
      authService.sessionEnded().catch(() => {});
      setUser(null);
      const { code, message } = e.detail ?? {};
      if (code === 'AUTH_TOKEN_INVALID') return;   // nothing useful to tell
      toast.warning(tx('Signed out'), { body: txApi(message), duration: 10_000 });
    };
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
  }, [toast]);

  useEffect(() => {
    authService.me().then(syncLanguage).then((u) => setUser(u)).catch(() => setUser(null)).finally(() => setReady(true));
  }, [syncLanguage]);

  // Keep tabs in sync: signing in or out in one tab does the same in the others.
  // Only a real sign-in / sign-out in another tab counts (not a rewrite of the same value), and several
  // events in a row lead to ONE check – so two open tabs can never set each other off in a loop.
  useEffect(() => {
    let timer = null;
    let last = signedInHere();
    const onStorage = (e) => {
      if (e.key !== SIGNED_IN_STORAGE_KEY && e.key !== 'clinicfinder_token' && e.key !== null) return;   // null: storage cleared
      if (e.oldValue === e.newValue) return;
      const now = signedInHere();
      if (e.key === SIGNED_IN_STORAGE_KEY && now === last) return;
      last = now;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!signedInHere()) { authService.sessionEnded().catch(() => {}); setUser(null); return; }
        authService.me().then(setUser).catch(() => setUser(null));
      }, 250);
    };
    window.addEventListener('storage', onStorage);
    return () => { clearTimeout(timer); window.removeEventListener('storage', onStorage); };
  }, []);

  // One day without activity signs out an open tab too (the server would refuse its next request anyway;
  // this makes it happen on time, even when the tab only checks notifications in the background).
  useEffect(() => {
    if (!user) return undefined;
    if (!readActivity()) writeActivity();
    let lastWrite = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastWrite > 30_000) { lastWrite = now; writeActivity(now); }
    };
    const check = () => {
      if (Date.now() - readActivity() <= SESSION_IDLE_MS) return;
      authService.logout().catch(() => {});
      setUser(null);
      toast.warning(tx('Signed out'), { body: tx(IDLE_MESSAGE), duration: 10_000 });
    };
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    check();
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(check, 60_000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [user, toast]);

  const login = useCallback(async (creds) => {
    writeActivity();
    const { user: u } = await authService.login(creds);
    const synced = await syncLanguage(u);
    setUser(synced);
    return synced;
  }, [syncLanguage]);
  const signup = useCallback(async (data) => {
    writeActivity();
    const { user: u } = await authService.signup(data);
    const synced = await syncLanguage(u);
    setUser(synced);
    return synced;
  }, [syncLanguage]);
  // Signing out keeps the email for the sign-in page (only an explicit sign-out: not an expired session or a closed account)
  const userRef = useRef(user);
  userRef.current = user;
  const logout = useCallback(async () => {
    const email = userRef.current?.email;
    await authService.logout();
    if (email) setLastEmail(email);
    setUser(null);
  }, []);
  const refresh = useCallback(async () => { const u = await authService.me(); setUser(u); return u; }, []);

  const value = useMemo(() => ({ user, ready, login, signup, logout, refresh, setUser }), [user, ready, login, signup, logout, refresh]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
