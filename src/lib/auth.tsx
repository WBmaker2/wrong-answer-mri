import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { clearSession, getRole, getToken, type Role } from './api';

interface AuthContextValue {
  role: Role | null;
  token: string | null;
  logout: () => void;
  refresh: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role | null>(() => getRole());
  const [token, setToken] = useState<string | null>(() => getToken());

  const refresh = useCallback(() => {
    setRole(getRole());
    setToken(getToken());
  }, []);

  useEffect(() => {
    const sync = () => refresh();
    window.addEventListener('mri:auth', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('mri:auth', sync);
      window.removeEventListener('storage', sync);
    };
  }, [refresh]);

  const logout = useCallback(() => {
    clearSession();
    setRole(null);
    setToken(null);
  }, []);

  const value = useMemo(
    () => ({ role, token, logout, refresh }),
    [role, token, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
