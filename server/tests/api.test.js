import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

// Gemini is replaced with a fake so tests are fast, free and work offline.
vi.mock("../services/gemini.js", () => ({
  PERSONAS: { default: { label: "Helpful", prompt: "" }, teacher: { label: "Teacher", prompt: "teach" } },
  systemPrompt: () => "system",
  streamAnswer: async function* () { yield { text: "Hello " }; yield { text: "world" }; },
  suggest: async () => ({ title: "Greeting chat", followups: ["One?", "Two?", "Three?"] }),
  embed: async (texts) => texts.map(() => [1, 0, 0]),
}));

let mongo, app;
beforeAll(async () => {
  // CI passes a ready MongoDB (MONGO_TEST_URI); locally an in-memory one is started.
  const external = process.env.MONGO_TEST_URI;
  if (!external) mongo = await MongoMemoryServer.create();
  // Set before the app loads, so values from a local .env file are not used.
  Object.assign(process.env, {
    MONGO_URI: external || mongo.getUri(), JWT_SECRET: "test-secret", ADMIN_EMAILS: "admin@test.com",
    DAILY_QUESTION_LIMIT: "4", SMTP_HOST: "", GOOGLE_CLIENT_ID: "", APP_URL: "http://app.test",
  });
  app = (await import("../server.js")).default;
}, 120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

const events = (res) => res.text.split("\n\n").filter((p) => p.startsWith("data: ")).map((p) => JSON.parse(p.slice(6)));
const signup = async (email, name = "Test User") => {
  const a = request.agent(app);
  const res = await a.post("/api/auth/signup").send({ name, email, password: "secret123" });
  expect(res.status).toBe(201);
  return a;
};
const ask = (a, body) => a.post("/api/qna/ask").send(body);

describe("auth", () => {
  it("signs up, reads /me, rejects duplicates and wrong passwords", async () => {
    const a = await signup("amy@test.com", "Amy");
    const me = await a.get("/api/auth/me");
    expect(me.body).toMatchObject({ name: "Amy", email: "amy@test.com", emailVerified: false, isAdmin: false, hasPassword: true });
    expect((await request(app).post("/api/auth/signup").send({ name: "X", email: "amy@test.com", password: "secret123" })).status).toBe(409);
    expect((await request(app).post("/api/auth/login").send({ email: "amy@test.com", password: "nope" })).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ email: "AMY@test.com", password: "secret123" })).status).toBe(200);
  });

  it("verifies email and resets a password with emailed links", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const a = await signup("bob@test.com");
    const verifyLink = log.mock.calls.flat().join(" ").match(/\/verify\/(\w+)/)[1];
    expect((await request(app).post("/api/auth/verify").send({ token: verifyLink })).status).toBe(200);
    expect((await a.get("/api/auth/me")).body.emailVerified).toBe(true);

    log.mockClear();
    expect((await request(app).post("/api/auth/forgot").send({ email: "bob@test.com" })).body.ok).toBe(true);
    const resetToken = log.mock.calls.flat().join(" ").match(/http:\/\/app\.test\/reset\/(\w+)/)[1];
    expect((await request(app).post("/api/auth/reset").send({ token: "wrong", password: "newpass1" })).status).toBe(400);
    expect((await request(app).post("/api/auth/reset").send({ token: resetToken, password: "newpass1" })).status).toBe(200);
    expect((await request(app).post("/api/auth/login").send({ email: "bob@test.com", password: "newpass1" })).status).toBe(200);
    // A reset link works only once
    expect((await request(app).post("/api/auth/reset").send({ token: resetToken, password: "again123" })).status).toBe(400);
    log.mockRestore();
  });

  it("updates profile and deletes the account with all data", async () => {
    const a = await signup("cat@test.com");
    expect((await a.patch("/api/auth/me").send({ name: "Cat", instructions: "Be brief" })).body).toMatchObject({ name: "Cat", instructions: "Be brief" });
    expect((await a.post("/api/auth/me/password").send({ current: "bad", password: "x123456" })).status).toBe(400);
    expect((await a.post("/api/auth/me/password").send({ current: "secret123", password: "x123456" })).status).toBe(200);
    const id = events(await ask(a, { question: "Hi" }))[0].conversationId;
    expect((await a.delete("/api/auth/me").send({ password: "x123456" })).status).toBe(200);
    expect((await a.get("/api/auth/me")).status).toBe(401);
    expect(await mongoose.model("Conversation").countDocuments({ _id: id })).toBe(0);
  });
});

describe("chat", () => {
  let a, cid;
  beforeAll(async () => { a = await signup("dan@test.com"); });

  it("streams an answer, saves it, and adds a title and follow-ups", async () => {
    const res = await ask(a, { question: "Say hello", persona: "teacher" });
    const ev = events(res);
    cid = ev[0].conversationId;
    expect(ev[0].userMessageId).toBeTruthy();
    expect(ev.filter((e) => e.t).map((e) => e.t).join("")).toBe("Hello world");
    expect(ev.find((e) => e.followups).followups).toHaveLength(3);
    const c = (await a.get("/api/qna/conversations/" + cid)).body;
    expect(c).toMatchObject({ title: "Greeting chat", persona: "teacher" });
    expect(c.messages.map((m) => m.role)).toEqual(["user", "model"]);
    expect(c.messages[1].followups).toEqual(["One?", "Two?", "Three?"]);
  });

  it("edits an earlier question and drops what came after it", async () => {
    await ask(a, { question: "Second question", conversationId: cid });
    let c = (await a.get("/api/qna/conversations/" + cid)).body;
    expect(c.messages).toHaveLength(4);
    await ask(a, { conversationId: cid, editMessageId: c.messages[0]._id, question: "Edited first" });
    c = (await a.get("/api/qna/conversations/" + cid)).body;
    expect(c.messages.map((m) => m.content)).toEqual(["Edited first", "Hello world"]);
  });

  it("renames, pins, searches and pages the chat list", async () => {
    expect((await a.patch("/api/qna/conversations/" + cid).send({ title: "My renamed chat", pinned: true })).status).toBe(200);
    const list = (await a.get("/api/qna/conversations")).body;
    expect(list.pinned[0]).toMatchObject({ title: "My renamed chat", pinned: true });
    expect((await a.get("/api/qna/conversations?q=renamed")).body.pinned).toHaveLength(1);
    expect((await a.get("/api/qna/conversations?q=Edited first")).body.pinned).toHaveLength(1); // matches message text
    expect((await a.get("/api/qna/conversations?q=zzz(")).body.pinned).toHaveLength(0);       // regex characters are safe
  });

  it("shares and unshares a chat", async () => {
    const { shareId } = (await a.post(`/api/qna/conversations/${cid}/share`)).body;
    expect((await request(app).get("/api/qna/shared/" + shareId)).body.title).toBe("My renamed chat");
    await a.delete(`/api/qna/conversations/${cid}/share`);
    expect((await request(app).get("/api/qna/shared/" + shareId)).status).toBe(404);
  });

  it("keeps other users out", async () => {
    const eve = await signup("eve@test.com");
    expect((await eve.get("/api/qna/conversations/" + cid)).status).toBe(404);
    expect((await eve.delete("/api/qna/conversations/" + cid)).status).toBe(200);
    expect((await a.get("/api/qna/conversations/" + cid)).status).toBe(200); // still there
    expect((await eve.get("/api/qna/conversations/not-an-id")).status).toBe(404);
  });

  it("enforces the daily question limit", async () => {
    // dan has asked 3 questions so far; the limit is 4
    expect((await ask(a, { question: "Fourth" })).status).toBe(200);
    const res = await ask(a, { question: "Fifth" });
    expect(res.status).toBe(429);
    expect((await a.get("/api/auth/me")).body.usage).toEqual({ count: 4, limit: 4 });
  });

  it("does not count a question when Gemini fails", async () => {
    const gemini = await import("../services/gemini.js");
    const spy = vi.spyOn(gemini, "streamAnswer").mockImplementation(async function* () { throw Object.assign(new Error("down"), { status: 503 }); });
    const b = await signup("hal@test.com");
    const ev = events(await ask(b, { question: "Hello?" }));
    expect(ev.find((e) => e.error).error).toMatch(/busy/);
    expect((await b.get("/api/auth/me")).body.usage.count).toBe(0);
    spy.mockRestore();
  });
});

describe("files and documents", () => {
  let a;
  beforeAll(async () => { a = await signup("fay@test.com"); });
  const b64 = (s) => Buffer.from(s).toString("base64");

  it("uploads an attachment and asks about it", async () => {
    expect((await a.post("/api/qna/attachments").send({ name: "x.exe", mimeType: "application/x-msdownload", data: b64("x") })).status).toBe(400);
    const up = await a.post("/api/qna/attachments").send({ name: "notes.txt", mimeType: "text/plain", data: b64("Some notes") });
    expect(up.status).toBe(201);
    const ev = events(await ask(a, { question: "Summarize", attachments: [up.body.id] }));
    const c = (await a.get("/api/qna/conversations/" + ev[0].conversationId)).body;
    expect(c.messages[0].attachments[0]).toMatchObject({ name: "notes.txt", mimeType: "text/plain" });
    const file = await a.get("/api/qna/attachments/" + up.body.id);
    expect(file.text).toBe("Some notes");
  });

  it("stores a document and cites it when answering", async () => {
    const d = await a.post("/api/docs").send({ name: "guide.md", mimeType: "text/markdown", data: b64("# Guide\n\nThe office opens at 9 am.") });
    expect(d.status).toBe(201);
    expect(d.body.chunks).toBe(1);
    const ev = events(await ask(a, { question: "When does the office open?", useDocs: true }));
    expect(ev.find((e) => e.done).sources).toEqual([{ title: "guide.md", uri: "", kind: "doc" }]);
    expect((await a.get("/api/docs")).body).toHaveLength(1);
    await a.delete("/api/docs/" + d.body._id);
    expect((await a.get("/api/docs")).body).toHaveLength(0);
  });
});

describe("admin", () => {
  it("is only for admins", async () => {
    const user = await signup("gus@test.com");
    expect((await user.get("/api/admin/stats")).status).toBe(403);
    const admin = await signup("admin@test.com", "Admin");
    const s = (await admin.get("/api/admin/stats")).body;
    expect(s.totals.users).toBeGreaterThan(3);
    expect(s.totals.questions).toBeGreaterThan(3);
    expect(s.questionsPerDay).toHaveLength(14);
    expect(s.questionsPerDay.at(-1).n).toBeGreaterThan(0);
    expect((await admin.get("/api/auth/me")).body).toMatchObject({ isAdmin: true, usage: { limit: null } });
  });
});

describe("chunkText", async () => {
  const { chunkText } = await import("../services/docs.js");
  it("splits long text into overlapping pieces", () => {
    const text = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
    const parts = chunkText(text, 300, 50);
    expect(parts.length).toBeGreaterThan(4);
    expect(parts.every((p) => p.length <= 300)).toBe(true);
    expect(chunkText("   ")).toEqual([]);
  });
});
