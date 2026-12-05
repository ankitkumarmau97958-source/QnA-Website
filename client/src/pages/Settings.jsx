import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { toggleTheme } from "../theme";

const size = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.ceil(b / 1024) + " KB");

function Section({ title, children, note }) {
  return <section className="panel"><h2>{title}</h2>{note && <p className="muted">{note}</p>}{children}</section>;
}

export default function Settings() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [profile, setProfile] = useState({ name: user.name, instructions: user.instructions || "" });
  const [pw, setPw] = useState({ current: "", password: "" });
  const [docs, setDocs] = useState([]);
  const [uploading, setUploading] = useState("");
  const [msg, setMsg] = useState({});   // { section: { ok | err } }
  const fileRef = useRef();

  useEffect(() => { api.docs().then(setDocs).catch(() => {}); api.me().then(setUser).catch(() => {}); }, []);
  const note = (k, v) => setMsg((m) => ({ ...m, [k]: v }));
  const Note = ({ k }) => msg[k] ? <div className={msg[k].err ? "err" : "ok"}>{msg[k].err || msg[k].ok}</div> : null;

  const saveProfile = async (e) => {
    e.preventDefault();
    try { setUser(await api.updateMe(profile)); note("profile", { ok: "Saved" }); } catch (x) { note("profile", { err: x.message }); }
  };
  const savePw = async (e) => {
    e.preventDefault();
    try { setUser(await api.changePassword(pw)); setPw({ current: "", password: "" }); note("pw", { ok: "Password updated" }); }
    catch (x) { note("pw", { err: x.message }); }
  };
  const upload = async (list) => {
    for (const f of list) {
      setUploading(f.name); note("docs", null);
      try { const d = await api.addDoc(f); setDocs((x) => [d, ...x]); note("docs", { ok: `"${f.name}" is ready to use` }); }
      catch (x) { note("docs", { err: `${f.name}: ${x.message}` }); }
    }
    setUploading("");
  };
  const removeDoc = async (d) => {
    if (!confirm(`Delete "${d.name}"?`)) return;
    await api.delDoc(d._id).catch(() => {});
    setDocs((x) => x.filter((y) => y._id !== d._id));
  };
  const deleteAccount = async () => {
    if (!confirm("Delete your account and ALL your chats and documents? This cannot be undone.")) return;
    const password = user.hasPassword ? prompt("Type your password to confirm") : "";
    if (password === null) return;
    try { await api.deleteMe(password); setUser(null); nav("/signup"); } catch (x) { note("danger", { err: x.message }); }
  };

  return (
    <div className="page">
      <header>
        <Link to="/" className="back">← Back to chat</Link>
        <h1 className="brand">Settings</h1>
        <button className="icon" onClick={toggleTheme} title="Switch theme">◐</button>
      </header>
      <div className="page-body">
        <Section title="Profile">
          <form onSubmit={saveProfile} className="stack">
            <label>Name<input value={profile.name} maxLength={80} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></label>
            <label>Email<input value={user.email} disabled /></label>
            <p className="muted small">
              {user.emailVerified ? "✅ Email confirmed" : "⚠️ Email not confirmed yet."}
              {user.google && " · Signed in with Google"}
            </p>
            <label>Custom instructions
              <textarea rows={4} maxLength={1500} value={profile.instructions}
                placeholder="Example: I'm a 2nd-year B.Tech student. Explain with simple examples and give Java code."
                onChange={(e) => setProfile({ ...profile, instructions: e.target.value })} />
              <span className="muted small">QnA follows these in every chat. {profile.instructions.length}/1500</span>
            </label>
            <Note k="profile" />
            <button className="primary">Save profile</button>
          </form>
        </Section>

        <Section title="Usage">
          {user.usage?.limit == null
            ? <p>You have no daily limit (admin). Questions today: <b>{user.usage?.count || 0}</b></p>
            : <>
              <p>Questions today: <b>{user.usage.count}</b> of <b>{user.usage.limit}</b>. The count resets at midnight (UTC).</p>
              <div className="meter"><i style={{ width: `${Math.min(100, (user.usage.count / user.usage.limit) * 100)}%` }} /></div>
            </>}
        </Section>

        <Section title="My documents" note="Upload notes, books or reports (PDF, TXT, MD, CSV, up to 3 MB). Then turn on “📚 My documents” in the chat to get answers from them.">
          <input ref={fileRef} type="file" accept=".pdf,.txt,.md,.csv" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = ""; }} />
          <button className="primary" onClick={() => fileRef.current.click()} disabled={!!uploading}>
            {uploading ? `Reading “${uploading}”…` : "＋ Upload document"}
          </button>
          <Note k="docs" />
          <ul className="doclist">
            {docs.length === 0 && <li className="muted">No documents yet.</li>}
            {docs.map((d) => (
              <li key={d._id}>
                <span>📄 {d.name}</span>
                <span className="muted small">{size(d.size)} · {d.chunks} parts · {new Date(d.createdAt).toLocaleDateString()}</span>
                <button className="mini danger" onClick={() => removeDoc(d)}>Delete</button>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={user.hasPassword ? "Change password" : "Set a password"}
          note={user.hasPassword ? null : "You sign in with Google. Add a password to also log in with your email."}>
          <form onSubmit={savePw} className="stack">
            {user.hasPassword && <input type="password" placeholder="Current password" autoComplete="current-password"
              value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />}
            <input type="password" placeholder="New password (6+ characters)" autoComplete="new-password" minLength={6}
              value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} required />
            <Note k="pw" />
            <button className="primary">{user.hasPassword ? "Update password" : "Set password"}</button>
          </form>
        </Section>

        <Section title="Delete account" note="Removes your account, all chats, shared links, files and documents for good.">
          <Note k="danger" />
          <button className="danger-btn" onClick={deleteAccount}>Delete my account</button>
        </Section>
      </div>
    </div>
  );
}
