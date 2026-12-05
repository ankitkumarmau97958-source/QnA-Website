import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { toggleTheme } from "../theme";

const fmtDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const niceMax = (n) => { if (n <= 4) return 4; const p = 10 ** Math.floor(Math.log10(n)); return Math.ceil(n / p) * p; };

function Tile({ label, value, sub }) {
  return <div className="tile"><span className="muted small">{label}</span><b>{value}</b>{sub && <span className="muted small">{sub}</span>}</div>;
}

// Single-series daily bar chart: hover a day for its exact number, or switch to a table.
function Bars({ title, data, unit }) {
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(...data.map((d) => d.n), 1));
  const total = data.reduce((s, d) => s + d.n, 0);
  return (
    <section className="panel">
      <div className="chart-head">
        <div><h2>{title}</h2><p className="muted small">Last 14 days · {total} {unit}</p></div>
        <button className="mini" onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</button>
      </div>
      {table ? (
        <table className="tbl"><thead><tr><th>Day</th><th>{unit}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.day}><td>{fmtDay(d.day)}</td><td>{d.n}</td></tr>)}</tbody></table>
      ) : (
        <div className="chart" role="img" aria-label={`${title}: ${data.map((d) => `${fmtDay(d.day)} ${d.n}`).join(", ")}`}>
          <div className="yaxis"><span>{max}</span><span>{max / 2}</span><span>0</span></div>
          <div className="plot">
            <div className="grid"><i /><i /><i /></div>
            {data.map((d, i) => (
              <div key={d.day} className="col" tabIndex={0}>
                <div className="bar" style={{ height: `${(d.n / max) * 100}%` }} />
                <div className="tip"><b>{d.n}</b> {unit}<br /><span>{fmtDay(d.day)}</span></div>
                <span className="xlab">{i % 2 === 1 || i === data.length - 1 ? fmtDay(d.day) : ""}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const [s, setS] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.stats().then(setS).catch((e) => setErr(e.message)); }, []);
  const t = s?.totals, rated = t ? t.up + t.down : 0;

  return (
    <div className="page wide">
      <header>
        <Link to="/" className="back">← Back to chat</Link>
        <h1 className="brand">Admin dashboard</h1>
        <button className="icon" onClick={toggleTheme} title="Switch theme">◐</button>
      </header>
      <div className="page-body">
        {!user.isAdmin && <div className="err">Only admins can see this page. Add your email to ADMIN_EMAILS on the server.</div>}
        {err && user.isAdmin && <div className="err">{err}</div>}
        {!s && !err && <span className="dots"><i /><i /><i /></span>}
        {s && <>
          <div className="tiles">
            <Tile label="Users" value={t.users} />
            <Tile label="Chats" value={t.conversations} />
            <Tile label="Questions asked" value={t.questions} />
            <Tile label="Documents uploaded" value={t.documents} />
            <Tile label="Answers rated helpful" value={rated ? Math.round((t.up / rated) * 100) + "%" : "—"} sub={`👍 ${t.up} · 👎 ${t.down}`} />
          </div>
          <div className="two">
            <Bars title="Questions per day" data={s.questionsPerDay} unit="questions" />
            <Bars title="New users per day" data={s.newUsersPerDay} unit="sign-ups" />
          </div>
          <section className="panel">
            <h2>Latest 👎 answers</h2>
            <p className="muted small">Read these to see where answers go wrong.</p>
            {s.badAnswers.length === 0 && <p className="muted">No thumbs-down answers yet. 🎉</p>}
            {s.badAnswers.map((b, i) => (
              <div key={i} className="bad">
                <div className="muted small">{b.title} · {new Date(b.at).toLocaleString()}</div>
                <p><b>Q:</b> {b.question || "—"}</p>
                <p className="muted"><b>A:</b> {b.answer}{b.answer.length >= 300 && "…"}</p>
              </div>
            ))}
          </section>
        </>}
      </div>
    </div>
  );
}
