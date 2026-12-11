import { FormEvent, useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

type User = { id: number; email: string; name: string; role: string };

export default function App() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  // On first load, restore the session if a saved token is still valid.
  // localStorage is fine for learning; httpOnly cookies are safer against XSS in production.
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return setLoading(false);
    fetch(API + "/api/me", { headers: { Authorization: "Bearer " + token } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => setUser(data.user))
      .catch(() => localStorage.removeItem("token"))
      .finally(() => setLoading(false));
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res = await fetch(API + "/api/auth/" + mode, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error ?? "Something went wrong.");
      localStorage.setItem("token", data.token);
      setUser(data.user);
    } catch {
      setError("Couldn't reach the server. Is the API running?");
    }
  }

  function logout() {
    localStorage.removeItem("token");
    setUser(null);
  }

  if (loading) return <p>Loading…</p>;

  if (user) {
    return (
      <main style={{ maxWidth: 420, margin: "48px auto" }}>
        <h1>Welcome, {user.name}</h1>
        <p>{user.email} · role: {user.role}</p>
        <button onClick={logout}>Log out</button>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 420, margin: "48px auto" }}>
      <h1>{mode === "login" ? "Log in" : "Create account"}</h1>
      <form onSubmit={submit} style={{ display: "grid", gap: 10 }}>
        {mode === "register" && <input name="name" placeholder="Name" required />}
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Password (8+ characters)" minLength={8} required />
        {mode === "register" && (
          <select name="role" defaultValue="CUSTOMER">
            <option value="CUSTOMER">I want to book services</option>
            <option value="OWNER">I run a business</option>
          </select>
        )}
        <button type="submit">{mode === "login" ? "Log in" : "Sign up"}</button>
      </form>
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      <button onClick={() => { setError(""); setMode(mode === "login" ? "register" : "login"); }}>
        {mode === "login" ? "Need an account? Sign up" : "Have an account? Log in"}
      </button>
    </main>
  );
}
