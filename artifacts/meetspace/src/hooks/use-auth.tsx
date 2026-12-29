import {
  createContext,
  useContext,
  ReactNode,
  useState,
  useCallback,
  useEffect,
} from "react";
import { useLocation } from "wouter";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import { getGetMeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  auth,
  googleProvider,
  isEmbeddedIframe,
  isLocalhostIP,
  getLocalhostUrl,
} from "@/lib/firebase";
import { ensureUserProfile } from "@/lib/firestore-meetings";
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
  firebaseUser: FirebaseUser | null;
  authLoading: boolean;
  signingInGoogle: boolean;
  authError: string | null;
  needsExternalBrowser: boolean;
  externalUrl: string;
  isFirebaseAuth: boolean;
  isDemo: boolean;
  hasBackend: boolean;
  isAuthenticated: boolean;
  setToken: (token: string | null, profile?: LocalUser | null) => void;
  signInWithGoogle: () => Promise<LocalUser | null>;
  clearAuthError: () => void;
  enterDemo: (name?: string, email?: string) => LocalUser;
  updateProfileName: (name: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function firebaseUserToLocal(u: FirebaseUser): LocalUser {
  return {
    id: u.uid,
    name: u.displayName || u.email?.split("@")[0] || "IntelMeet User",
    email: u.email || "",
    avatarUrl: u.photoURL || null,
    createdAt: u.metadata.creationTime
      ? new Date(u.metadata.creationTime).toISOString()
      : new Date().toISOString(),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() =>
    localStorage.getItem("meetspace_token")
  );
  const [user, setUser] = useState<LocalUser | null>(() => getLocalUser());
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsExternalBrowser, setNeedsExternalBrowser] = useState(false);
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const hasBackend = isBackendConfigured();
  const externalUrl = getLocalhostUrl();

  // Normalize 127.0.0.1 to localhost once on load so Google Sign-In popup succeeds.
  useEffect(() => {
    if (isLocalhostIP()) {
      window.location.replace(getLocalhostUrl());
    }
  }, []);

  // Listen to Firebase Auth state continuously.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        const mapped = firebaseUserToLocal(fbUser);
        setUser(mapped);
        saveLocalUser(mapped);
        setAuthError(null);
        setNeedsExternalBrowser(false);
        // Ensure PII-free public profile exists in Firestore.
        ensureUserProfile({
          uid: fbUser.uid,
          displayName: mapped.name,
          photoURL: fbUser.photoURL || "",
        }).catch(() => {});
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<LocalUser | null> => {
    setAuthError(null);
    setNeedsExternalBrowser(false);

    if (isLocalhostIP()) {
      window.location.replace(getLocalhostUrl());
      return null;
    }

    if (isEmbeddedIframe()) {
      setNeedsExternalBrowser(true);
    }

    setSigningInGoogle(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const mapped = firebaseUserToLocal(cred.user);
      setFirebaseUser(cred.user);
      setUser(mapped);
      saveLocalUser(mapped);
      localStorage.removeItem("meetspace_token");
      setTokenState(null);
      await ensureUserProfile({
        uid: cred.user.uid,
        displayName: mapped.name,
        photoURL: cred.user.photoURL || "",
      });
      return mapped;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || "";
      if (
        code === "auth/popup-blocked" ||
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request" ||
        code === "auth/unauthorized-domain"
      ) {
        setNeedsExternalBrowser(true);
        setAuthError(
          code === "auth/unauthorized-domain"
            ? "Sign-in popup isn't authorized for this domain yet. If you just deployed, wait ~60s and reload, or open in a standalone browser."
            : "Sign-in popup was blocked or closed. Click 'Open in Browser to Sign In' below or allow popups and try again."
        );
      } else {
        setAuthError(
          err instanceof Error ? err.message : "Could not complete Google Sign-In. Please try again."
        );
      }
      return null;
    } finally {
      setSigningInGoogle(false);
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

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

  const enterDemo = useCallback((name?: string, email?: string) => {
    const { user: guest, token: demoToken } = createGuestUser(name || "Guest Host", email);
    setTokenState(demoToken);
    setUser(guest);
    return guest;
  }, []);

  const updateProfileName = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      if (firebaseUser) {
        updateProfile(firebaseUser, { displayName: clean }).catch(() => {});
        ensureUserProfile({
          uid: firebaseUser.uid,
          displayName: clean,
          photoURL: firebaseUser.photoURL || "",
        }).catch(() => {});
      }
      if (user) {
        const next = { ...user, name: clean };
        setUser(next);
        saveLocalUser(next);
      } else {
        enterDemo(clean);
      }
    },
    [user, firebaseUser, enterDemo]
  );

  const logout = useCallback(async () => {
    localStorage.removeItem("meetspace_token");
    setTokenState(null);
    if (firebaseUser) {
      await signOut(auth).catch(() => {});
      setFirebaseUser(null);
    }
    setUser(null);
    queryClient.removeQueries({ queryKey: getGetMeQueryKey() });
    setLocation("/");
  }, [firebaseUser, queryClient, setLocation]);

  const isFirebaseAuth = Boolean(firebaseUser);
  const isAuthenticated = isFirebaseAuth || Boolean(token);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        firebaseUser,
        authLoading,
        signingInGoogle,
        authError,
        needsExternalBrowser,
        externalUrl,
        isFirebaseAuth,
        isDemo: !isFirebaseAuth && (!hasBackend || isDemoToken(token)),
        hasBackend,
        isAuthenticated,
        setToken,
        signInWithGoogle,
        clearAuthError,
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