import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { api, stream } from "../api";
import { useAuth } from "../AuthContext";
import { toggleTheme } from "../theme";

const SUGGEST = ["Explain how JWT authentication works", "What is the difference between a process and a thread?", "Give me a 5-day plan to learn React"];

export default function Chat() {
  const { user, logout } = useAuth();
  const [convs, setConvs] = useState([]);
  const [cid, setCid] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState("");
  const abort = useRef();
  const end = useRef();

  const refresh = () => api.list().then(setConvs).catch(() => {});
  useEffect(() => { refresh(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: busy ? "auto" : "smooth" }); }, [msgs]);
  const flash = (t) => { setToast(t); setTimeout(() => setToast(""), 2000); };

  const openChat = async (id) => {
    abort.current?.abort(); setCid(id); setErr(""); setMenu(false);
    setMsgs((await api.get(id)).messages);
  };
  const newChat = () => { abort.current?.abort(); setCid(null); setMsgs([]); setErr(""); setMenu(false); };

  const patchLast = (fn) => setMsgs((m) => { const c = [...m]; c[c.length - 1] = fn(c.at(-1)); return c; });

  const run = async (body, base) => {
    setBusy(true); setErr("");
    setMsgs([...base, { role: "model", content: "" }]);
    abort.current = new AbortController();
    try {
      await stream(body, (e) => {
        if (e.conversationId) setCid(e.conversationId);
        if (e.t) patchLast((l) => ({ ...l, content: l.content + e.t }));
        if (e.error) setErr(e.error);
        if (e.done && e.messageId) patchLast((l) => ({ ...l, _id: e.messageId }));
      }, abort.current.signal);
    } catch (x) { if (x.name !== "AbortError") setErr(x.message); }
    setMsgs((m) => (m.at(-1)?.content === "" ? m.slice(0, -1) : m));
    setBusy(false); refresh();
  };

  const send = (text = input) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    run({ question: q, conversationId: cid }, [...msgs, { role: "user", content: q }]);
  };
  const regen = () => run({ conversationId: cid, regenerate: true }, msgs.slice(0, -1));
  const vote = (i, v) => {
    const m = msgs[i], val = m.feedback === v ? 0 : v;
    setMsgs((x) => x.map((y, j) => (j === i ? { ...y, feedback: val } : y)));
    api.feedback(cid, m._id, val).catch(() => {});
  };
  const share = async () => {
    try {
      const { shareId } = await api.share(cid);
      await navigator.clipboard.writeText(`${location.origin}/s/${shareId}`);
      flash("Share link copied");
    } catch (x) { flash(x.message); }
  };
  const copy = (t) => { navigator.clipboard.writeText(t); flash("Copied"); };
  const remove = async (id, e) => { e.stopPropagation(); await api.del(id); if (id === cid) newChat(); refresh(); };

  return (
    <div className="app">
      <aside className={"side" + (menu ? " open" : "")}>
        <button className="primary" onClick={newChat}>＋ New chat</button>
        <div className="list">
          {convs.length === 0 && <p className="muted pad">Your questions will appear here.</p>}
          {convs.map((c) => (
            <div key={c._id} className={"item" + (c._id === cid ? " on" : "")} onClick={() => openChat(c._id)}>
              <span>{c.title}</span>
              <button title="Delete chat" onClick={(e) => remove(c._id, e)}>✕</button>
            </div>
          ))}
        </div>
        <div className="user"><span>{user.name}</span><button onClick={logout}>Log out</button></div>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}

      <main className="main">
        <header>
          <button className="icon menu" onClick={() => setMenu(!menu)} title="Chats">☰</button>
          <h1 className="brand">QnA</h1>
          <div>
            {cid && <button className="icon" onClick={share} title="Copy share link">🔗</button>}
            <button className="icon" onClick={toggleTheme} title="Switch theme">◐</button>
          </div>
        </header>

        <div className="msgs">
          {!msgs.length && (
            <div className="empty">
              <h2>What do you want to know, {user.name.split(" ")[0]}?</h2>
              <div className="chips">{SUGGEST.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
            </div>
          )}
          {msgs.map((m, i) => {
            const last = i === msgs.length - 1, live = busy && last && m.role === "model";
            return (
              <div key={i} className={"msg " + m.role}>
                <div className="bubble">
                  {m.role === "user" ? m.content
                    : m.content ? <ReactMarkdown>{m.content}</ReactMarkdown>
                    : <span className="dots"><i /><i /><i /></span>}
                  {live && m.content && <span className="caret" />}
                </div>
                {m.role === "model" && m.content && !live && (
                  <div className="acts">
                    <button onClick={() => copy(m.content)}>Copy</button>
                    {last && <button onClick={regen}>↻ Regenerate</button>}
                    {m._id && <>
                      <button className={m.feedback === 1 ? "on" : ""} onClick={() => vote(i, 1)} title="Good answer">👍</button>
                      <button className={m.feedback === -1 ? "on" : ""} onClick={() => vote(i, -1)} title="Bad answer">👎</button>
                    </>}
                  </div>
                )}
              </div>
            );
          })}
          {err && <div className="err">{err}</div>}
          <div ref={end} />
        </div>

        <div className="composer">
          <textarea rows={1} value={input} placeholder="Ask anything…  (Enter to send, Shift+Enter for a new line)"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
          {busy
            ? <button className="send stop" onClick={() => abort.current?.abort()} title="Stop answering">■</button>
            : <button className="send" onClick={() => send()} disabled={!input.trim()} title="Send">➤</button>}
        </div>
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
