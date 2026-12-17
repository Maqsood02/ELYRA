import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../services/apiClient";
import type { UserProfile } from "../types/elyra";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  requestRegisterOtp: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ message: string; expiresInSeconds: number; cooldownSeconds: number }>;
  verifyRegisterOtp: (email: string, otp: string) => Promise<void>;
  loginAsGuest: (name?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const DEMO_USER_KEY = "emotisense_demo_user";

function readCachedDemoUser(): UserProfile | null {
  try {
    const saved = localStorage.getItem(DEMO_USER_KEY);
    return saved ? (JSON.parse(saved) as UserProfile) : null;
  } catch {
    return null;
  }
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialDemo = readCachedDemoUser();
  const [user, setUser] = useState<UserProfile | null>(initialDemo);
  const [loading, setLoading] = useState(!initialDemo);

  const refreshProfile = useCallback(async () => {
    try {
      const session = await api.auth.session();
      if (session.authenticated && session.user) {
        setUser(session.user);
        return;
      }
    } catch {
      // Backend offline -> fall back to cached local demo user if present
    }

    setUser(readCachedDemoUser());
  }, []);

  useEffect(() => {
    void refreshProfile().finally(() => setLoading(false));
  }, [refreshProfile]);

  const login = async (email: string, password: string) => {
    await api.auth.login({ email, password });
    localStorage.removeItem(DEMO_USER_KEY);
    await refreshProfile();
  };

  const register = async (name: string, email: string, password: string) => {
    await api.auth.register({ name, email, password });
    localStorage.removeItem(DEMO_USER_KEY);
    await refreshProfile();
  };

  const requestRegisterOtp = async (name: string, email: string, password: string) => {
    return api.auth.requestRegisterOtp({ name, email, password });
  };

  const verifyRegisterOtp = async (email: string, otp: string) => {
    const res = await api.auth.verifyRegisterOtp({ email, otp });
    localStorage.removeItem(DEMO_USER_KEY);
    if (res.user) {
      setUser(res.user as UserProfile);
    } else {
      await refreshProfile();
    }
  };

  const loginAsGuest = async (name?: string) => {
    const demoProfile: UserProfile = {
      id: "demo-user-1",
      name: name?.trim() || "Maqsood MD",
      email: "maqsoodmd.ac.in@gmail.com",
      role: "RESEARCHER",
      createdAt: new Date().toISOString(),
      cameraPreferences: "{}",
      privacyPreferences: "{}",
      notificationPreferences: "{}",
      theme: "botanical",
    };
    try {
      localStorage.setItem(DEMO_USER_KEY, JSON.stringify(demoProfile));
    } catch {
      // Local storage disabled or quota exceeded
    }
    setUser(demoProfile);
  };

  const logout = async () => {
    try {
      localStorage.removeItem(DEMO_USER_KEY);
      await api.auth.logout();
    } catch {
      // Fall through
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        refreshProfile,
        login,
        register,
        requestRegisterOtp,
        verifyRegisterOtp,
        loginAsGuest,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
export default AuthProvider;
