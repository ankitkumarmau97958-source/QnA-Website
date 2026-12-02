const j = async (url, opts = {}) => {
  const r = await fetch("/api" + url, {
    credentials: "include", headers: { "Content-Type": "application/json" }, ...opts,
    body: opts.body && JSON.stringify(opts.body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong");
  return d;
};
export const api = {
  me: () => j("/auth/me"),
  login: (b) => j("/auth/login", { method: "POST", body: b }),
  signup: (b) => j("/auth/signup", { method: "POST", body: b }),
  logout: () => j("/auth/logout", { method: "POST" }),
  list: () => j("/qna/conversations"),
  get: (id) => j("/qna/conversations/" + id),
  del: (id) => j("/qna/conversations/" + id, { method: "DELETE" }),
  feedback: (id, mid, value) => j(`/qna/conversations/${id}/messages/${mid}/feedback`, { method: "PATCH", body: { value } }),
  share: (id) => j(`/qna/conversations/${id}/share`, { method: "POST" }),
  shared: (s) => j("/qna/shared/" + s),
};

// Reads the Server-Sent Events stream from POST /ask
export async function stream(body, onEvent, signal) {
  const r = await fetch("/api/qna/ask", {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal,
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Request failed");
  const rd = r.body.getReader(), dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop();
    parts.forEach((p) => p.startsWith("data: ") && onEvent(JSON.parse(p.slice(6))));
  }
}
