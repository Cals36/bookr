import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { api, getToken, Role, setToken, User } from "./api";

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string, role: Role) => Promise<User>;
  logout: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

// Holds the signed-in user for the whole app so any page can read it with useAuth().
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Only "loading" if there's a saved token to verify; otherwise we already know we're logged out.
  const [loading, setLoading] = useState(Boolean(getToken()));

  // Restore the session on page load. Protected routes wait for this to finish, so a
  // refresh doesn't briefly bounce a logged-in user to the login page.
  useEffect(() => {
    if (!getToken()) return;
    api<{ user: User }>("/api/me")
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  async function authenticate(path: string, body: object) {
    const data = await api<{ token: string; user: User }>(path, { method: "POST", body });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }

  const value: AuthState = {
    user,
    loading,
    login: (email, password) => authenticate("/api/auth/login", { email, password }),
    register: (name, email, password, role) => authenticate("/api/auth/register", { name, email, password, role }),
    logout: () => {
      setToken(null);
      setUser(null);
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
