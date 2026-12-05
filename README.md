# QnA

React + CSS | Node.js + Express | MongoDB | Google Gemini

## Run it
```bash
# 1. API
cd server
cp .env.example .env      # add MONGO_URI, JWT_SECRET, GEMINI_API_KEY
npm install && npm run dev

# 2. Web app (new terminal)
cd client
npm install && npm run dev   # http://localhost:5173
```
Get a Gemini key at https://aistudio.google.com/apikey. Change `GEMINI_MODEL` in `.env` to use a different model.

## Features
**Chat:** word-by-word streaming, stop, regenerate, edit and resend an earlier question, copy, 👍/👎, follow-up question suggestions,
AI-written chat titles, answer styles (Helpful, Teacher, Coder, Short answers, Hinglish), custom instructions, a link for every chat (`/c/:id`).

**Answers:** syntax-highlighted code with a copy button, math formulas (KaTeX), tables, 🌐 Google web search with source links,
📎 image / PDF / text attachments (button, paste or drag and drop), 📚 answers from your own uploaded documents (RAG with Gemini embeddings).

**Voice:** 🎤 speak your question and 🔊 listen to answers (browser speech, works best in Chrome and Edge).

**Chats:** search (titles and messages), pin, rename, delete, load more, public share link with "Stop sharing", export as Markdown or PDF.

**Account:** email + password or Sign in with Google, email confirmation, forgot / reset password, settings page (name, instructions,
password, documents, usage), delete account, daily question limit with a counter.

**Admin** (`/admin`, for emails in `ADMIN_EMAILS`): users, chats, questions, documents, share of helpful answers,
questions and sign-ups per day, and the latest 👎 answers.

**Quality:** API tests (Vitest + Supertest + in-memory MongoDB, Gemini mocked) and GitHub Actions CI.

## Server settings (`server/.env`, and the same in Vercel)
| Name | Needed? | What it does |
|---|---|---|
| `MONGO_URI`, `JWT_SECRET`, `GEMINI_API_KEY` | yes | database, login cookies, AI |
| `CLIENT_URL` | yes | website address (CORS) |
| `APP_URL` | for emails | website address used in email links |
| `ADMIN_EMAILS` | optional | comma-separated emails that can open `/admin` |
| `DAILY_QUESTION_LIMIT` | optional | questions per user per day (default 50, admins have no limit) |
| `GOOGLE_CLIENT_ID` | optional | turns on "Sign in with Google" |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | optional | sends verification and reset emails. Without them the links are printed in the server log |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_EMBED_MODEL` | optional | model names |

## Tests
```bash
cd server && npm test
```
The first run downloads MongoDB for the test database. On Windows that download is large, so if MongoDB is installed, point the
tests at it instead:
`$env:MONGOMS_SYSTEM_BINARY="C:\Program Files\MongoDB\Server\9.0\bin\mongod.exe"; npm test`

## Production notes
Set `NODE_ENV=production` (secure cookie), serve the client and API under one domain (or behind a reverse proxy), and restrict `CLIENT_URL`.
Uploads are limited to 3 MB per file so they fit in Vercel's 4.5 MB request limit.
