import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError, errorMessage, setCsrfToken, setUnauthorizedHandler } from '../lib/api';
import { applyAppearance, watchSystemTheme } from '../lib/theme';
import type { AuthResponse, Meta, User } from '../lib/types';

export interface SetupInput {
  username: string;
  displayName: string;
  password: string;
}

export interface RegisterInput extends SetupInput {
  token: string;
}

interface AuthContextValue {
  user: User | null;
  meta: Meta | null;
  booting: boolean;
  bootError: string | null;
  retryBoot: () => void;
  login: (username: string, password: string) => Promise<User>;
  setup: (input: SetupInput) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  setUser: (user: User) => void;
  updateUser: (patch: Partial<User>) => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootNonce, setBootNonce] = useState(0);

  const boot = useCallback(async () => {
    setBooting(true);
    setBootError(null);
    try {
      const metaRes = await api<Meta>('/api/meta', { skipUnauthorizedHandler: true });
      setMeta(metaRes);
      try {
        const me = await api<AuthResponse>('/api/auth/me', { skipUnauthorizedHandler: true });
        setCsrfToken(me.csrfToken);
        setUserState(me.user);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setCsrfToken(null);
          setUserState(null);
        } else {
          throw error;
        }
      }
    } catch (error) {
      setBootError(errorMessage(error, 'Could not reach the Dreal server. Please try again.'));
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot, bootNonce]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCsrfToken(null);
      setUserState(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const prefs = user?.preferences;
  const themeMode = prefs?.themeMode ?? 'dark';
  const accent = prefs?.accent ?? 'blue';

  useEffect(() => {
    applyAppearance(themeMode, accent);
  }, [themeMode, accent]);

  useEffect(() => {
    if (themeMode !== 'system') return undefined;
    return watchSystemTheme(() => applyAppearance('system', accent));
  }, [themeMode, accent]);

  const applyAuth = useCallback((response: AuthResponse): User => {
    setCsrfToken(response.csrfToken);
    setUserState(response.user);
    setMeta((current) => (current ? { ...current, initialized: true } : current));
    return response.user;
  }, []);

  const login = useCallback(
    async (username: string, password: string): Promise<User> => {
      const response = await api<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: { username, password },
        skipUnauthorizedHandler: true,
      });
      return applyAuth(response);
    },
    [applyAuth],
  );

  const setup = useCallback(
    async (input: SetupInput): Promise<User> => {
      const response = await api<AuthResponse>('/api/auth/setup', {
        method: 'POST',
        body: input,
        skipUnauthorizedHandler: true,
      });
      return applyAuth(response);
    },
    [applyAuth],
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<User> => {
      const response = await api<AuthResponse>('/api/auth/register', {
        method: 'POST',
        body: input,
        skipUnauthorizedHandler: true,
      });
      return applyAuth(response);
    },
    [applyAuth],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api('/api/auth/logout', { method: 'POST', skipUnauthorizedHandler: true });
    } catch {
      // The local session is cleared even if the server could not be reached.
    } finally {
      setCsrfToken(null);
      setUserState(null);
    }
  }, []);

  const deleteAccount = useCallback(async (password: string): Promise<void> => {
    await api('/api/auth/account', { method: 'DELETE', body: { password } });
    setCsrfToken(null);
    setUserState(null);
  }, []);

  const setUser = useCallback((next: User) => setUserState(next), []);

  const updateUser = useCallback((patch: Partial<User>) => {
    setUserState((current) => (current ? { ...current, ...patch } : current));
  }, []);

  const refreshMe = useCallback(async () => {
    const response = await api<AuthResponse>('/api/auth/me');
    setCsrfToken(response.csrfToken);
    setUserState(response.user);
  }, []);

  const retryBoot = useCallback(() => setBootNonce((value) => value + 1), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      meta,
      booting,
      bootError,
      retryBoot,
      login,
      setup,
      register,
      logout,
      deleteAccount,
      setUser,
      updateUser,
      refreshMe,
    }),
    [
      user,
      meta,
      booting,
      bootError,
      retryBoot,
      login,
      setup,
      register,
      logout,
      deleteAccount,
      setUser,
      updateUser,
      refreshMe,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside an AuthProvider.');
  return context;
}
