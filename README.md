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
Signup/login (JWT in httpOnly cookie), chat with history, word-by-word streaming, stop, regenerate, copy, thumbs up/down, public share link, dark mode, responsive layout.

## Production notes
Set `NODE_ENV=production` (secure cookie), serve the client and API under one domain (or behind a reverse proxy), and restrict `CLIENT_URL`.
