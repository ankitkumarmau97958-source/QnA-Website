import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, stream, fileType, MAX_FILE } from "../api";
import { useAuth } from "../AuthContext";
import { toggleTheme } from "../theme";
import Markdown from "../Markdown";
import Sidebar from "../Sidebar";

const SUGGEST = ["Explain how JWT authentication works", "What is the difference between a process and a thread?",
  "Give me a 5-day plan to learn React", "Solve x² − 5x + 6 = 0 step by step"];
const ACCEPT = ".png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.csv";
const OK_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain", "text/markdown", "text/csv"];
const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
const fileUrl = (id) => `/api/qna/attachments/${id}`;

// Markdown → plain text for reading aloud
const plain = (md) => md.replace(/```[\s\S]*?```/g, " (code block) ").replace(/\$\$[\s\S]*?\$\$/g, " (formula) ")
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_`>|~]/g, "").replace(/\n+/g, ". ");

export default function Chat() {
  const { user, setUser } = useAuth();
  const { id: routeId } = useParams();
  const nav = useNavigate();
  const [cid, setCid] = useState(null);
  const [conv, setConv] = useState(null);          // { title, shareId, pinned }
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [menu, setMenu] = useState(false);          // mobile sidebar
  const [more, setMore] = useState(false);          // ⋯ chat menu
  const [toast, setToast] = useState("");
  const [listKey, setListKey] = useState(0);
  const [personas, setPersonas] = useState([]);
  const [persona, setPersona] = useState("default");
  const [webSearch, setWebSearch] = useState(false);
  const [useDocs, setUseDocs] = useState(false);
  const [files, setFiles] = useState([]);           // pending attachments
  const [editing, setEditing] = useState(null);     // { i, text }
  const [speaking, setSpeaking] = useState(null);
  const [listening, setListening] = useState(false);
  const [usage, setUsage] = useState(user.usage);
  const [hideVerify, setHideVerify] = useState(false);
  const abort = useRef(), end = useRef(), cidRef = useRef(null), runId = useRef(0), rec = useRef(), fileInput = useRef();

  const refresh = () => setListKey((k) => k + 1);
  const flash = (t, ms = 2200) => { setToast(t); setTimeout(() => setToast(""), ms); };
  const [mailOn, setMailOn] = useState(false);       // the server can send emails
  useEffect(() => {
    api.personas().then(setPersonas).catch(() => {});
    api.config().then((c) => setMailOn(Boolean(c.emailEnabled))).catch(() => {});
    return () => speechSynthesis.cancel();
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: busy ? "auto" : "smooth" }); }, [msgs]);
  useEffect(() => { document.title = conv?.title ? `${conv.title} · QnA` : "QnA"; }, [conv?.title]);

  // The open chat follows the URL (/c/:id), so chats can be bookmarked and reopened after a refresh.
  useEffect(() => {
    const id = routeId || null;
    if (id === cidRef.current) return;
    abort.current?.abort(); speechSynthesis.cancel(); setSpeaking(null);
    cidRef.current = id; setCid(id); setErr(""); setEditing(null); setMenu(false); setMore(false);
    if (!id) { setMsgs([]); setConv(null); return; }
    setMsgs([]);
    api.get(id).then((c) => {
      if (cidRef.current !== id) return;
      setMsgs(c.messages); setConv({ title: c.title, shareId: c.shareId, pinned: c.pinned }); setPersona(c.persona || "default");
    }).catch((e) => setErr(e.message));
  }, [routeId]);

  const openChat = (id) => nav(`/c/${id}`);
  const newChat = () => { setPersona("default"); nav("/"); };
  const patchLast = (fn) => setMsgs((m) => { const c = [...m]; c[c.length - 1] = fn(c.at(-1)); return c; });

  const run = async (body, base) => {
    const me = ++runId.current;
    setBusy(true); setErr(""); speechSynthesis.cancel(); setSpeaking(null);
    setMsgs([...base, { role: "model", content: "" }]);
    abort.current = new AbortController();
    let answerId = null, runConv = body.conversationId;
    try {
      await stream({ ...body, persona, webSearch, useDocs }, (e) => {
        if (e.conversationId) runConv = e.conversationId;
        if (e.conversationId && e.conversationId !== cidRef.current && runId.current === me) {
          cidRef.current = e.conversationId; setCid(e.conversationId);
          setConv({ title: body.question?.slice(0, 60) || "New chat" });
          nav(`/c/${e.conversationId}`, { replace: true });
        }
        if (e.userMessageId) setMsgs((m) => m.map((x, i) => (i === m.length - 2 && x.role === "user" ? { ...x, _id: e.userMessageId } : x)));
        if (e.usage) { setUsage(e.usage); setUser((u) => u && { ...u, usage: e.usage }); }
        if (e.t && runId.current === me) patchLast((l) => ({ ...l, content: l.content + e.t }));
        if (e.error) setErr(e.error);
        if (e.notice) { flash(e.notice, 6000); setWebSearch(false); }
        if (e.done) {
          answerId = e.messageId;
          if (e.messageId && runId.current === me) patchLast((l) => ({ ...l, _id: e.messageId, sources: e.sources }));
          if (runId.current === me) setBusy(false);
        }
        if (e.followups) setMsgs((m) => m.map((x) => (x._id === answerId ? { ...x, followups: e.followups } : x)));
        if (e.title) { if (cidRef.current === runConv) setConv((c) => ({ ...c, title: e.title })); refresh(); }
      }, abort.current.signal);
    } catch (x) { if (x.name !== "AbortError") setErr(x.message); }
    if (runId.current === me) {
      setMsgs((m) => (m.at(-1)?.role === "model" && m.at(-1).content === "" ? m.slice(0, -1) : m));
      setBusy(false);
    }
    refresh();
  };

  const send = (text = input) => {
    const q = text.trim(), ready = files.filter((f) => f.id);
    if ((!q && !ready.length) || busy) return;
    if (files.some((f) => !f.id)) return flash("Wait for the files to finish uploading");
    setInput(""); setFiles([]);
    run({ question: q, conversationId: cidRef.current, attachments: ready.map((f) => f.id) },
      [...msgs, { role: "user", content: q, attachments: ready.map((f) => ({ file: f.id, name: f.name, mimeType: f.mimeType })) }]);
  };
  const regen = () => run({ conversationId: cid, regenerate: true }, msgs.slice(0, -1));
  const saveEdit = () => {
    const { i, text } = editing, q = text.trim(), m = msgs[i];
    if (!q || busy) return;
    setEditing(null);
    run({ conversationId: cid, editMessageId: m._id, question: q }, [...msgs.slice(0, i), { ...m, content: q }]);
  };
  const vote = (i, v) => {
    const m = msgs[i], val = m.feedback === v ? 0 : v;
    setMsgs((x) => x.map((y, j) => (j === i ? { ...y, feedback: val } : y)));
    api.feedback(cid, m._id, val).catch(() => {});
  };

  // --- attachments
  const attach = (list) => {
    const picked = [...list].slice(0, 5 - files.length);
    if (list.length > picked.length) flash("You can attach up to 5 files");
    for (const file of picked) {
      const type = fileType(file);
      if (!OK_TYPES.includes(type)) { flash(`"${file.name}" is not supported. Use images, PDF or text files.`); continue; }
      if (file.size > MAX_FILE) { flash(`"${file.name}" is bigger than 3 MB`); continue; }
      const key = Math.random().toString(36).slice(2);
      const preview = type.startsWith("image/") ? URL.createObjectURL(file) : null;
      setFiles((f) => [...f, { key, name: file.name, mimeType: type, preview }]);
      api.upload(file)
        .then((r) => setFiles((f) => f.map((x) => (x.key === key ? { ...x, id: r.id } : x))))
        .catch((e) => { flash(e.message); setFiles((f) => f.filter((x) => x.key !== key)); });
    }
  };
  const onPaste = (e) => { const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); attach(fs); } };
  const onDrop = (e) => { e.preventDefault(); if (e.dataTransfer.files.length) attach(e.dataTransfer.files); };

  // --- voice
  const listen = () => {
    if (!SR) return flash("Voice input works in Chrome and Edge");
    if (listening) return rec.current?.stop();
    const r = new SR();
    r.lang = navigator.language || "en-US"; r.interimResults = true;
    const start = input ? input.trimEnd() + " " : "";
    r.onresult = (e) => setInput(start + [...e.results].map((x) => x[0].transcript).join(""));
    r.onend = () => setListening(false);
    r.onerror = (e) => { setListening(false); if (e.error === "not-allowed") flash("Allow microphone access to use voice input"); };
    r.start(); rec.current = r; setListening(true);
  };
  const speak = (i, text) => {
    speechSynthesis.cancel();
    if (speaking === i) return setSpeaking(null);
    // Chrome stops long speech after ~15s, so speak sentence by sentence.
    const parts = plain(text).match(/[^.!?]+[.!?]*/g) || [];
    parts.forEach((p, k) => {
      const u = new SpeechSynthesisUtterance(p);
      if (k === parts.length - 1) u.onend = () => setSpeaking(null);
      speechSynthesis.speak(u);
    });
    setSpeaking(i);
  };

  // --- chat menu actions
  const share = async () => {
    setMore(false);
    try {
      const { shareId } = await api.share(cid);
      setConv((c) => ({ ...c, shareId }));
      await navigator.clipboard.writeText(`${location.origin}/s/${shareId}`);
      flash("Share link copied"); refresh();
    } catch (x) { flash(x.message); }
  };
  const unshare = async () => {
    setMore(false);
    try { await api.unshare(cid); setConv((c) => ({ ...c, shareId: null })); flash("Link turned off. The old link no longer works."); refresh(); }
    catch (x) { flash(x.message); }
  };
  const togglePin = async () => {
    setMore(false);
    try { await api.update(cid, { pinned: !conv?.pinned }); setConv((c) => ({ ...c, pinned: !c?.pinned })); refresh(); } catch {}
  };
  const exportMd = () => {
    setMore(false);
    const title = conv?.title || "QnA chat";
    const body = msgs.map((m) => {
      const files = m.attachments?.length ? `\n\n_Attached: ${m.attachments.map((a) => a.name).join(", ")}_` : "";
      const src = m.sources?.length ? "\n\n**Sources:**\n" + m.sources.map((s) => `- ${s.uri ? `[${s.title}](${s.uri})` : s.title}`).join("\n") : "";
      return `## ${m.role === "user" ? "You" : "QnA"}\n\n${m.content}${files}${src}`;
    }).join("\n\n---\n\n");
    const url = URL.createObjectURL(new Blob([`# ${title}\n\n${body}\n`], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: title.replace(/[^\w\- ]+/g, "").trim().slice(0, 50) + ".md" });
    a.click(); URL.revokeObjectURL(url);
  };
  const exportPdf = () => { setMore(false); setTimeout(() => window.print(), 50); };
  const changePersona = (p) => { setPersona(p); if (cid) api.update(cid, { persona: p }).catch(() => {}); };
  const copy = (t) => { navigator.clipboard.writeText(t); flash("Copied"); };
  const limitHit = usage?.limit != null && usage.count >= usage.limit;

  return (
    <div className="app">
      <Sidebar open={menu} cid={cid} onOpen={openChat} onNew={newChat} reloadKey={listKey}
        onDeleted={(id) => id === cid && newChat()}
        onRenamed={(id, title) => id === cid && setConv((c) => ({ ...c, title }))} />
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}

      <main className="main" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
        <header>
          <button className="icon menu" onClick={() => setMenu(!menu)} title="Chats">☰</button>
          <h1 className="brand title">{conv?.title || "QnA"}</h1>
          <div className="head-acts">
            <select className="persona" value={persona} onChange={(e) => changePersona(e.target.value)} title="Answer style">
              {personas.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            {cid && (
              <div className="dropdown">
                <button className="icon" onClick={() => setMore(!more)} title="Chat options">⋯</button>
                {more && <>
                  <div className="click-away" onClick={() => setMore(false)} />
                  <div className="pop">
                    <button onClick={share}>🔗 {conv?.shareId ? "Copy share link" : "Share (copy public link)"}</button>
                    {conv?.shareId && <button onClick={unshare}>🚫 Stop sharing</button>}
                    <button onClick={togglePin}>📌 {conv?.pinned ? "Unpin" : "Pin to top"}</button>
                    <button onClick={exportMd}>⤓ Export as Markdown</button>
                    <button onClick={exportPdf}>🖨 Save as PDF</button>
                  </div>
                </>}
              </div>
            )}
            <button className="icon" onClick={toggleTheme} title="Switch theme">◐</button>
          </div>
        </header>

        {mailOn && !user.emailVerified && !hideVerify && (
          <div className="banner">
            Please confirm your email ({user.email}).
            <button onClick={() => api.resendVerify().then((r) => flash(r.sent ? "Confirmation email sent" : "Email is not set up on the server")).catch((e) => flash(e.message))}>Resend link</button>
            <button onClick={() => setHideVerify(true)} title="Hide">✕</button>
          </div>
        )}

        <div className="msgs">
          <h1 className="print-title">{conv?.title}</h1>
          {!msgs.length && !routeId && (
            <div className="empty">
              <h2>What do you want to know{user.name ? `, ${user.name.split(" ")[0]}` : ""}?</h2>
              <p className="muted">Ask anything, attach an image or PDF, or turn on web search for current news.</p>
              <div className="chips">{SUGGEST.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
            </div>
          )}
          {msgs.map((m, i) => {
            const last = i === msgs.length - 1, live = busy && last && m.role === "model";
            if (m.role === "user" && editing?.i === i) return (
              <div key={i} className="msg user editing">
                <textarea autoFocus value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveEdit(); } if (e.key === "Escape") setEditing(null); }} />
                <div className="acts"><button onClick={() => setEditing(null)}>Cancel</button><button className="on" onClick={saveEdit}>Send</button></div>
              </div>
            );
            return (
              <div key={m._id || i} className={"msg " + m.role}>
                {m.attachments?.length > 0 && (
                  <div className="files">
                    {m.attachments.map((a, k) => a.mimeType?.startsWith("image/") && a.file
                      ? <a key={k} href={fileUrl(a.file)} target="_blank" rel="noreferrer"><img src={fileUrl(a.file)} alt={a.name} /></a>
                      : <a key={k} className="file" href={a.file ? fileUrl(a.file) : undefined} target="_blank" rel="noreferrer">📄 {a.name}</a>)}
                  </div>
                )}
                {(m.content || m.role === "model") && (
                  <div className="bubble">
                    {m.role === "user" ? m.content
                      : m.content ? <Markdown>{m.content}</Markdown>
                      : <span className="dots"><i /><i /><i /></span>}
                    {live && m.content && <span className="caret" />}
                  </div>
                )}
                {m.sources?.length > 0 && (
                  <div className="sources">
                    <span>Sources:</span>
                    {m.sources.map((s, k) => s.uri
                      ? <a key={k} href={s.uri} target="_blank" rel="noopener noreferrer">{k + 1}. {s.title}</a>
                      : <span key={k} className="src">📚 {s.title}</span>)}
                  </div>
                )}
                {m.role === "user" && !busy && m._id && (
                  <div className="acts user-acts">
                    <button onClick={() => copy(m.content)}>Copy</button>
                    <button onClick={() => setEditing({ i, text: m.content })}>✎ Edit</button>
                  </div>
                )}
                {m.role === "model" && m.content && !live && (
                  <div className="acts">
                    <button onClick={() => copy(m.content)}>Copy</button>
                    <button onClick={() => speak(i, m.content)}>{speaking === i ? "■ Stop" : "🔊 Listen"}</button>
                    {last && <button onClick={regen} disabled={busy || limitHit}>↻ Regenerate</button>}
                    {m._id && <>
                      <button className={m.feedback === 1 ? "on" : ""} onClick={() => vote(i, 1)} title="Good answer">👍</button>
                      <button className={m.feedback === -1 ? "on" : ""} onClick={() => vote(i, -1)} title="Bad answer">👎</button>
                    </>}
                  </div>
                )}
                {m.role === "model" && last && !busy && m.followups?.length > 0 && (
                  <div className="chips follow">{m.followups.map((f) => <button key={f} onClick={() => send(f)}>{f}</button>)}</div>
                )}
              </div>
            );
          })}
          {err && <div className="err">{err}</div>}
          <div ref={end} />
        </div>

        <div className="composer-wrap">
          {files.length > 0 && (
            <div className="pending">
              {files.map((f) => (
                <div key={f.key} className={"chip-file" + (f.id ? "" : " loading")}>
                  {f.preview ? <img src={f.preview} alt="" /> : <span>📄</span>}
                  <span className="fname">{f.name}</span>
                  <button title="Remove" onClick={() => setFiles((x) => x.filter((y) => y.key !== f.key))}>✕</button>
                </div>
              ))}
            </div>
          )}
          <div className="composer">
            <textarea rows={1} value={input} disabled={limitHit}
              placeholder={limitHit ? "You've reached today's question limit. Come back tomorrow!" : listening ? "Listening… speak now" : "Ask anything…  (Enter to send, Shift+Enter for a new line)"}
              onChange={(e) => setInput(e.target.value)} onPaste={onPaste}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            {busy
              ? <button className="send stop" onClick={() => abort.current?.abort()} title="Stop answering">■</button>
              : <button className="send" onClick={() => send()} disabled={(!input.trim() && !files.length) || limitHit} title="Send">➤</button>}
          </div>
          <div className="tools">
            <input ref={fileInput} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { attach(e.target.files); e.target.value = ""; }} />
            <button onClick={() => fileInput.current.click()} title="Attach image, PDF or text file (or paste / drop)">📎 Attach</button>
            <button className={listening ? "on rec" : ""} onClick={listen} title="Speak your question">🎤 {listening ? "Stop" : "Voice"}</button>
            <button className={webSearch ? "on" : ""} onClick={() => setWebSearch(!webSearch)} title="Search Google for up-to-date answers">🌐 Web search</button>
            <button className={useDocs ? "on" : ""} onClick={() => setUseDocs(!useDocs)} title="Answer from documents you uploaded in Settings">📚 My documents</button>
            {usage?.limit != null && <span className={"usage" + (limitHit ? " full" : "")}>{usage.count}/{usage.limit} today</span>}
          </div>
        </div>
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
