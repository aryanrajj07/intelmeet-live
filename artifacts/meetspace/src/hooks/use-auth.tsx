import { createContext, useContext, ReactNode, useState, useCallback, useEffect } from "react";
import { useLocation } from "wouter";
import { getGetMeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  LocalUser,
  createGuestUser,
  getLocalUser,
  isBackendConfigured,
  isDemoToken,
  saveLocalUser,
} from "@/lib/demo-store";

interface AuthContextType {
  token: string | null;
  user: LocalUser | null;
  isDemo: boolean;
  hasBackend: boolean;
  isAuthenticated: boolean;
  setToken: (token: string | null, profile?: LocalUser | null) => void;
  enterDemo: (name?: string, email?: string) => LocalUser;
  updateProfileName: (name: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => {
    return localStorage.getItem("meetspace_token");
  });
  const [user, setUser] = useState<LocalUser | null>(() => getLocalUser());
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const hasBackend = isBackendConfigured();

  useEffect(() => {
    if (token && isDemoToken(token) && !user) {
      const created = createGuestUser("Guest Host");
      setUser(created.user);
    }
  }, [token, user]);

  const setToken = useCallback((newToken: string | null, profile?: LocalUser | null) => {
    if (newToken) {
      localStorage.setItem("meetspace_token", newToken);
    } else {
      localStorage.removeItem("meetspace_token");
    }
    setTokenState(newToken);
    if (profile !== undefined) {
      setUser(profile);
      if (profile) saveLocalUser(profile);
    }
  }, []);

  const enterDemo = useCallback(
    (name?: string, email?: string) => {
      const { user: guest, token: demoToken } = createGuestUser(name || "Guest Host", email);
      setTokenState(demoToken);
      setUser(guest);
      return guest;
    },
    []
  );

  const updateProfileName = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      if (user) {
        const next = { ...user, name: clean };
        setUser(next);
        saveLocalUser(next);
      } else {
        enterDemo(clean);
      }
    },
    [user, enterDemo]
  );

  const logout = useCallback(() => {
    localStorage.removeItem("meetspace_token");
    setTokenState(null);
    queryClient.removeQueries({ queryKey: getGetMeQueryKey() });
    setLocation("/");
  }, [queryClient, setLocation]);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        isDemo: !hasBackend || isDemoToken(token),
        hasBackend,
        isAuthenticated: Boolean(token),
        setToken,
        enterDemo,
        updateProfileName,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}