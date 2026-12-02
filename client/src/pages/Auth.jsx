import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { toggleTheme } from "../theme";

export default function Auth({ mode }) {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/" replace />;
  const signup = mode === "signup";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { setUser(await api[mode](f)); nav("/"); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <div className="center">
      <button className="icon corner" onClick={toggleTheme} title="Switch theme">◐</button>
      <form className="card" onSubmit={submit}>
        <h1 className="brand">QnA</h1>
        <p className="muted">{signup ? "Create an account to save your questions." : "Log in to pick up where you left off."}</p>
        {signup && <input placeholder="Full name" value={f.name} onChange={set("name")} required />}
        <input type="email" placeholder="Email" value={f.email} onChange={set("email")} required />
        <input type="password" placeholder="Password (6+ characters)" value={f.password} onChange={set("password")} required />
        {err && <div className="err">{err}</div>}
        <button className="primary" disabled={busy}>{busy ? "Please wait…" : signup ? "Create account" : "Log in"}</button>
        <p className="muted">{signup ? "Already registered?" : "New here?"} <Link to={signup ? "/login" : "/signup"}>{signup ? "Log in" : "Create an account"}</Link></p>
      </form>
    </div>
  );
}
