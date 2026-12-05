import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";
import { useAuth } from "./AuthContext";

// Chat list with search, pinning, renaming, deleting and "load more".
export default function Sidebar({ open, cid, onOpen, onNew, onDeleted, reloadKey, onRenamed }) {
  const { user, logout } = useAuth();
  const [data, setData] = useState({ pinned: [], items: [], hasMore: false });
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [renaming, setRenaming] = useState(null); // { id, title }
  const timer = useRef();

  // Accepts both the new { pinned, items } reply and an older server's plain list.
  const norm = (d) => (Array.isArray(d) ? { pinned: [], items: d, hasMore: false }
    : { pinned: d?.pinned || [], items: d?.items || [], hasMore: Boolean(d?.hasMore) });
  const load = (query = q) => api.list({ q: query }).then((d) => setData(norm(d))).catch(() => {});
  useEffect(() => { load(); }, [reloadKey]);
  const search = (v) => { setQ(v); clearTimeout(timer.current); timer.current = setTimeout(() => load(v), 300); };

  const more = async () => {
    setLoading(true);
    try {
      const next = norm(await api.list({ q, before: data.items.at(-1)?.updatedAt }));
      setData((d) => ({ ...d, items: [...d.items, ...next.items], hasMore: next.hasMore }));
    } catch {}
    setLoading(false);
  };
  const pin = async (c, e) => { e.stopPropagation(); await api.update(c._id, { pinned: !c.pinned }).catch(() => {}); load(); };
  const remove = async (c, e) => {
    e.stopPropagation();
    if (!confirm(`Delete "${c.title}"? This cannot be undone.`)) return;
    await api.del(c._id).catch(() => {});
    onDeleted(c._id); load();
  };
  const saveName = async () => {
    const { id, title } = renaming; setRenaming(null);
    if (!title.trim()) return;
    try { await api.update(id, { title }); onRenamed(id, title.trim()); load(); } catch {}
  };

  const row = (c) => (
    <div key={c._id} className={"item" + (c._id === cid ? " on" : "")} onClick={() => renaming?.id !== c._id && onOpen(c._id)}>
      {renaming?.id === c._id
        ? <input className="rename" autoFocus value={renaming.title} maxLength={80} onClick={(e) => e.stopPropagation()}
            onChange={(e) => setRenaming({ ...renaming, title: e.target.value })} onBlur={saveName}
            onKeyDown={(e) => { if (e.key === "Enter") saveName(); if (e.key === "Escape") setRenaming(null); }} />
        : <span title={c.title}>{c.shareId && <i className="tag" title="Shared">🔗</i>}{c.title}</span>}
      <div className="row-acts">
        <button title="Rename" onClick={(e) => { e.stopPropagation(); setRenaming({ id: c._id, title: c.title }); }}>✎</button>
        <button title={c.pinned ? "Unpin" : "Pin to top"} className={c.pinned ? "pinned" : ""} onClick={(e) => pin(c, e)}>📌</button>
        <button title="Delete chat" className="danger" onClick={(e) => remove(c, e)}>✕</button>
      </div>
    </div>
  );

  const empty = !data.pinned.length && !data.items.length;
  return (
    <aside className={"side" + (open ? " open" : "")}>
      <button className="primary" onClick={onNew}>＋ New chat</button>
      <input className="search" type="search" placeholder="🔍 Search chats" value={q} onChange={(e) => search(e.target.value)} />
      <div className="list">
        {empty && <p className="muted pad">{q ? "No chats match your search." : "Your questions will appear here."}</p>}
        {data.pinned.length > 0 && <><div className="group">Pinned</div>{data.pinned.map(row)}<div className="group">Recent</div></>}
        {data.items.map(row)}
        {data.hasMore && <button className="ghost" onClick={more} disabled={loading}>{loading ? "Loading…" : "Load more"}</button>}
      </div>
      <div className="side-user">
        <span className="who" title={user.email}>{user.name}</span>
        <div>
          {user.isAdmin && <Link className="mini" to="/admin" title="Admin dashboard">📊</Link>}
          <Link className="mini" to="/settings" title="Settings">⚙</Link>
          <button className="mini" onClick={logout}>Log out</button>
        </div>
      </div>
    </aside>
  );
}
