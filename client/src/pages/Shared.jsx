import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { api } from "../api";

export default function Shared() {
  const { shareId } = useParams();
  const [c, setC] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.shared(shareId).then(setC).catch((e) => setErr(e.message)); }, [shareId]);
  return (
    <div className="shared">
      <h1>{c?.title || "Shared chat"}</h1>
      {err && <div className="err">{err}</div>}
      {c?.messages.map((m, i) => (
        <div key={i} className={"msg " + m.role}>
          <div className="bubble">{m.role === "user" ? m.content : <ReactMarkdown>{m.content}</ReactMarkdown>}</div>
        </div>
      ))}
      <Link to="/signup" className="primary linkbtn">Ask your own questions</Link>
    </div>
  );
}
