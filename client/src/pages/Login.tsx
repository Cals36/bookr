import { FormEvent, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Role } from "../api";
import { useAuth } from "../auth";

export default function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  // Set by the business page when it sent a logged-out visitor here.
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    const password = String(f.get("password"));
    try {
      const user =
        mode === "login"
          ? await login(email, password)
          : await register(String(f.get("name")), email, password, f.get("role") as Role);
      // Owners go to their dashboard; customers return to where they were. The startsWith
      // check keeps the target an internal path.
      navigate(user.role === "OWNER" ? "/dashboard" : from?.startsWith("/") ? from : "/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="narrow">
      <h1>{mode === "login" ? "Log in" : "Create account"}</h1>
      <form onSubmit={submit} className="stack">
        {mode === "register" && <input name="name" placeholder="Name" required />}
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Password (8+ characters)" minLength={8} required />
        {mode === "register" && (
          <select name="role" defaultValue="CUSTOMER">
            <option value="CUSTOMER">I want to book services</option>
            <option value="OWNER">I run a business</option>
          </select>
        )}
        <button type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}</button>
      </form>
      {error && <p className="msg error" role="alert">{error}</p>}
      <button className="link" onClick={() => { setError(""); setMode(mode === "login" ? "register" : "login"); }}>
        {mode === "login" ? "Need an account? Sign up" : "Have an account? Log in"}
      </button>
    </div>
  );
}
