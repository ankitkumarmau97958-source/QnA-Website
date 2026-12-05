import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import Markdown from "../Markdown";

export default function Shared() {
  const { shareId } = useParams();
  const [c, setC] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.shared(shareId).then(setC).catch((e) => setErr(e.message)); }, [shareId]);
  useEffect(() => { if (c?.title) document.title = `${c.title} · QnA`; }, [c]);
  return (
    <div className="shared">
      <p className="muted">Shared from <b>QnA</b></p>
      <h1>{c?.title || "Shared chat"}</h1>
      {err && <div className="err">{err}</div>}
      {c?.messages.map((m, i) => (
        <div key={i} className={"msg " + m.role}>
          {m.attachments?.length > 0 && <div className="files">{m.attachments.map((a, k) => <span key={k} className="file">📄 {a.name}</span>)}</div>}
          {m.content && <div className="bubble">{m.role === "user" ? m.content : <Markdown>{m.content}</Markdown>}</div>}
          {m.sources?.length > 0 && (
            <div className="sources"><span>Sources:</span>
              {m.sources.map((s, k) => s.uri ? <a key={k} href={s.uri} target="_blank" rel="noopener noreferrer">{k + 1}. {s.title}</a>
                : <span key={k} className="src">📚 {s.title}</span>)}
            </div>
          )}
        </div>
      ))}
      <Link to="/signup" className="primary linkbtn">Ask your own questions</Link>
    </div>
  );
}
