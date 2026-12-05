const j = async (url, opts = {}) => {
  const r = await fetch("/api" + url, {
    credentials: "include", headers: { "Content-Type": "application/json" }, ...opts,
    body: opts.body && JSON.stringify(opts.body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || (r.status === 413 ? "That file is too big" : "Something went wrong"));
  return d;
};
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

export const api = {
  config: () => j("/auth/config"),
  me: () => j("/auth/me"),
  login: (b) => j("/auth/login", { method: "POST", body: b }),
  signup: (b) => j("/auth/signup", { method: "POST", body: b }),
  google: (credential) => j("/auth/google", { method: "POST", body: { credential } }),
  logout: () => j("/auth/logout", { method: "POST" }),
  forgot: (email) => j("/auth/forgot", { method: "POST", body: { email } }),
  reset: (token, password) => j("/auth/reset", { method: "POST", body: { token, password } }),
  verify: (token) => j("/auth/verify", { method: "POST", body: { token } }),
  resendVerify: () => j("/auth/verify/resend", { method: "POST" }),
  updateMe: (b) => j("/auth/me", { method: "PATCH", body: b }),
  changePassword: (b) => j("/auth/me/password", { method: "POST", body: b }),
  deleteMe: (password) => j("/auth/me", { method: "DELETE", body: { password } }),

  personas: () => j("/qna/personas"),
  list: (o = {}) => j("/qna/conversations?" + qs(o)),
  get: (id) => j("/qna/conversations/" + id),
  update: (id, b) => j("/qna/conversations/" + id, { method: "PATCH", body: b }),
  del: (id) => j("/qna/conversations/" + id, { method: "DELETE" }),
  feedback: (id, mid, value) => j(`/qna/conversations/${id}/messages/${mid}/feedback`, { method: "PATCH", body: { value } }),
  share: (id) => j(`/qna/conversations/${id}/share`, { method: "POST" }),
  unshare: (id) => j(`/qna/conversations/${id}/share`, { method: "DELETE" }),
  shared: (s) => j("/qna/shared/" + s),
  upload: (file) => readFile(file).then((b) => j("/qna/attachments", { method: "POST", body: b })),

  docs: () => j("/docs"),
  addDoc: (file) => readFile(file).then((b) => j("/docs", { method: "POST", body: b })),
  delDoc: (id) => j("/docs/" + id, { method: "DELETE" }),

  stats: () => j("/admin/stats"),
};

// Browsers sometimes leave .md/.csv types empty, so fall back to the file extension.
const EXT = { md: "text/markdown", txt: "text/plain", csv: "text/csv", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
export const fileType = (f) => EXT[f.name.split(".").pop().toLowerCase()] || f.type;
export const MAX_FILE = 3 * 1024 * 1024;

function readFile(file) {
  if (file.size > MAX_FILE) return Promise.reject(new Error(`"${file.name}" is bigger than 3 MB`));
  return new Promise((ok, fail) => {
    const rd = new FileReader();
    rd.onload = () => ok({ name: file.name, mimeType: fileType(file), data: String(rd.result).split(",")[1] });
    rd.onerror = () => fail(new Error("Could not read the file"));
    rd.readAsDataURL(file);
  });
}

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
