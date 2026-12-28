import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { AppUser } from "../types";

export interface SavedProfile {
  id: string;
  username: string;
  name: string;
  role: "admin" | "user";
}

interface AuthContextType {
  currentUser: AppUser | null;
  token: string | null;
  hasAdmin: boolean | null;
  isLoading: boolean;
  error: string | null;
  savedProfiles: SavedProfile[];
  pendingProfilePrompt: boolean;
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (username: string, password: string, name?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  setupAdmin: (username: string, password: string, name?: string) => Promise<{ success: boolean; error?: string }>;
  loginWithProfile: (userId: string) => Promise<{ success: boolean; error?: string }>;
  saveCurrentAsProfile: () => Promise<boolean>;
  dismissProfilePrompt: () => void;
  removeSavedProfile: (userId: string) => Promise<void>;
  refreshProfiles: () => Promise<SavedProfile[]>;
  refreshStatus: () => Promise<void>;
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const TOKEN_KEY = "app_auth_token";

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_KEY) || null;
    } catch {
      return null;
    }
  });
  const [hasAdmin, setHasAdmin] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const [pendingProfilePrompt, setPendingProfilePrompt] = useState<boolean>(false);

  // Helper to execute authenticated requests
  const authFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || {});
      const activeToken = token || localStorage.getItem(TOKEN_KEY);
      if (activeToken) {
        headers.set("Authorization", `Bearer ${activeToken}`);
      }
      return fetch(url, {
        ...init,
        headers,
      });
    },
    [token]
  );

  // Load saved profiles verified by server HttpOnly cookie
  const refreshProfiles = useCallback(async (): Promise<SavedProfile[]> => {
    try {
      const res = await fetch("/api/auth/profiles", {
        credentials: "same-origin",
      });
      if (res.ok) {
        const data = await res.json();
        const list: SavedProfile[] = Array.isArray(data.profiles) ? data.profiles : [];
        setSavedProfiles(list);
        return list;
      }
    } catch (err) {
      console.warn("[Auth] Failed to load saved profiles:", err);
    }
    return [];
  }, []);

  // Check auth and admin status on mount or when token changes
  const refreshStatus = useCallback(async () => {
    try {
      setIsLoading(true);
      const activeToken = token || localStorage.getItem(TOKEN_KEY);
      const headers: Record<string, string> = {};
      if (activeToken) {
        headers["Authorization"] = `Bearer ${activeToken}`;
      }

      const [res] = await Promise.all([
        fetch("/api/auth/status", { headers }),
        refreshProfiles(),
      ]);

      if (res.ok) {
        const data = await res.json();
        setHasAdmin(data.hasAdmin);
        if (data.currentUser) {
          setCurrentUser(data.currentUser);
        } else {
          setCurrentUser(null);
          // If token was invalid on server, clear it
          if (activeToken) {
            localStorage.removeItem(TOKEN_KEY);
            setToken(null);
          }
        }
      }
    } catch (err) {
      console.error("[Auth] Error checking auth status:", err);
    } finally {
      setIsLoading(false);
    }
  }, [token, refreshProfiles]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const maybePromptSaveProfile = async (userId: string) => {
    const latest = await refreshProfiles();
    if (!latest.some((p) => p.id === userId)) {
      setPendingProfilePrompt(true);
    } else {
      setPendingProfilePrompt(false);
    }
  };

  // Login handler
  const login = async (username: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      setError(null);
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "بيانات الدخول غير صحيحة";
        setError(msg);
        return { success: false, error: msg };
      }

      if (data.token && data.user) {
        localStorage.setItem(TOKEN_KEY, data.token);
        localStorage.removeItem("active_folder_id");
        await maybePromptSaveProfile(data.user.id);
        setToken(data.token);
        setCurrentUser(data.user);
        return { success: true };
      }
      return { success: false, error: "استجابة غير متوقعة من السيرفر" };
    } catch (err: any) {
      const msg = err.message || "خطأ في الاتصال بالسيرفر";
      setError(msg);
      return { success: false, error: msg };
    }
  };

  // Setup first admin account
  const setupAdmin = async (
    username: string,
    password: string,
    name?: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      setError(null);
      const res = await fetch("/api/auth/setup-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, name }),
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "فشل إنشاء الحساب الرئيسي";
        setError(msg);
        return { success: false, error: msg };
      }

      if (data.token && data.user) {
        localStorage.setItem(TOKEN_KEY, data.token);
        await maybePromptSaveProfile(data.user.id);
        setToken(data.token);
        setCurrentUser(data.user);
        setHasAdmin(true);
        return { success: true };
      }
      return { success: false, error: "استجابة غير متوقعة من السيرفر" };
    } catch (err: any) {
      const msg = err.message || "خطأ في الاتصال بالسيرفر";
      setError(msg);
      return { success: false, error: msg };
    }
  };

  // Logout handler (keeps saved profiles cookie intact)
  const logout = async () => {
    try {
      const activeToken = token || localStorage.getItem(TOKEN_KEY);
      if (activeToken) {
        await fetch("/api/auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${activeToken}` },
        });
      }
    } catch (e) {
      console.warn("[Auth] Error logging out:", e);
    } finally {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem("cached_folders");
      localStorage.removeItem("cached_cards");
      localStorage.removeItem("active_folder_id");
      setPendingProfilePrompt(false);
      setToken(null);
      setCurrentUser(null);
      refreshProfiles();
    }
  };

  // User registration
  const register = async (
    username: string,
    password: string,
    name?: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      setError(null);
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, name }),
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "فشل إنشاء الحساب";
        setError(msg);
        return { success: false, error: msg };
      }

      if (data.token && data.user) {
        localStorage.setItem(TOKEN_KEY, data.token);
        await maybePromptSaveProfile(data.user.id);
        setToken(data.token);
        setCurrentUser(data.user);
        return { success: true };
      }
      return { success: false, error: "استجابة غير متوقعة من السيرفر" };
    } catch (err: any) {
      const msg = err.message || "خطأ في الاتصال بالسيرفر";
      setError(msg);
      return { success: false, error: msg };
    }
  };

  // 1-click sign-in via server-verified HttpOnly saved profile cookie
  const loginWithProfile = async (userId: string): Promise<{ success: boolean; error?: string }> => {
    try {
      setError(null);
      const res = await fetch("/api/auth/profiles/login", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "fetch",
        },
        body: JSON.stringify({ userId }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          refreshProfiles();
        }
        const msg = data.error || "تعذّر الدخول بالبروفايل";
        setError(msg);
        return { success: false, error: msg };
      }

      if (data.token && data.user) {
        localStorage.setItem(TOKEN_KEY, data.token);
        localStorage.removeItem("active_folder_id");
        setPendingProfilePrompt(false);
        setToken(data.token);
        setCurrentUser(data.user);
        return { success: true };
      }
      return { success: false, error: "استجابة غير متوقعة من السيرفر" };
    } catch (err: any) {
      const msg = err.message || "خطأ في الاتصال بالسيرفر";
      setError(msg);
      return { success: false, error: msg };
    }
  };

  // Save current user as a remembered profile on this browser
  const saveCurrentAsProfile = async (): Promise<boolean> => {
    try {
      const activeToken = token || localStorage.getItem(TOKEN_KEY);
      if (!activeToken) {
        setPendingProfilePrompt(false);
        return false;
      }
      const res = await fetch("/api/auth/profiles/remember", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          Authorization: `Bearer ${activeToken}`,
        },
      });
      if (res.ok) {
        await refreshProfiles();
        setPendingProfilePrompt(false);
        return true;
      }
    } catch (err) {
      console.warn("[Auth] Failed to remember profile:", err);
    }
    setPendingProfilePrompt(false);
    return false;
  };

  const dismissProfilePrompt = () => {
    setPendingProfilePrompt(false);
  };

  const removeSavedProfile = async (userId: string) => {
    setSavedProfiles((prev) => prev.filter((p) => p.id !== userId));
    try {
      await fetch(`/api/auth/profiles/${encodeURIComponent(userId)}`, {
        method: "DELETE",
        credentials: "same-origin",
        headers: {
          "X-Requested-With": "fetch",
        },
      });
    } catch (err) {
      console.warn("[Auth] Failed to remove saved profile:", err);
    }
    refreshProfiles();
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        token,
        hasAdmin,
        isLoading,
        error,
        savedProfiles,
        pendingProfilePrompt,
        login,
        register,
        logout,
        setupAdmin,
        loginWithProfile,
        saveCurrentAsProfile,
        dismissProfilePrompt,
        removeSavedProfile,
        refreshProfiles,
        refreshStatus,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
