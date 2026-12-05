import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";

const Card = ({ children }) => <div className="center"><div className="card"><h1 className="brand">QnA</h1>{children}</div></div>;

export function Forgot() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { setState(await api.forgot(email)); } catch (x) { setState({ error: x.message }); }
    setBusy(false);
  };
  if (state?.ok) return (
    <Card>
      <p>If <b>{email}</b> has an account, a reset link is on its way. Check your inbox and spam folder.</p>
      {!state.emailEnabled && <p className="muted">Email sending is not set up on this server, so the link was written to the server log.</p>}
      <Link to="/login">Back to log in</Link>
    </Card>
  );
  return (
    <Card>
      <form onSubmit={submit} className="stack">
        <p className="muted">Enter your email and we'll send you a link to choose a new password.</p>
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        {state?.error && <div className="err">{state.error}</div>}
        <button className="primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
        <Link to="/login" className="small">Back to log in</Link>
      </form>
    </Card>
  );
}

export function Reset() {
  const { token } = useParams();
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { setUser(await api.reset(token, pw)); nav("/"); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <Card>
      <form onSubmit={submit} className="stack">
        <p className="muted">Choose a new password.</p>
        <input type="password" placeholder="New password (6+ characters)" value={pw} onChange={(e) => setPw(e.target.value)}
          required minLength={6} autoFocus autoComplete="new-password" />
        {err && <div className="err">{err} <Link to="/forgot">Get a new link</Link></div>}
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save password and log in"}</button>
      </form>
    </Card>
  );
}

export function Verify() {
  const { token } = useParams();
  const { reload } = useAuth();
  const [state, setState] = useState("…");
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return; once.current = true;
    api.verify(token).then(() => { setState("ok"); reload(); }).catch((e) => setState(e.message));
  }, [token]);
  return (
    <Card>
      {state === "…" ? <span className="dots"><i /><i /><i /></span>
        : state === "ok" ? <p>✅ Your email is confirmed. Thank you!</p>
        : <div className="err">{state}</div>}
      <Link to="/">Go to QnA</Link>
    </Card>
  );
}
