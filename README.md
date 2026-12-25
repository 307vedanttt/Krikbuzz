# Krikbuzz Live

Real-time cricket match centre built with **Node.js + Express + `ws` + SQLite (`node:sqlite`)** and **Next.js 15 + React 19 + Tailwind CSS**.

## Quick Start

### 1. Backend API & Demo Simulator (`http://localhost:4000`)
```powershell
npm install --prefix backend
npm run dev --prefix backend
```

Environment variables (`backend/.env`, see `backend/.env.example`):
- `PORT` — API & WebSocket port (default `4000`).
- `JWT_SECRET` — secret used to sign Bearer JWTs.
- `DEMO_BALL_INTERVAL_MS` — interval for the looping `demo` match (default `2500`, always under 3s).
- `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` — optional OpenAI-compatible LLM (OpenAI, Groq, OpenRouter, Gemini compatible endpoint) for live commentary phrasing, chat moderation, and Q&A wording. When unset, the server falls back to deterministic cricket templates and local keyword moderation without inventing stats.
- `REDIS_URL` — optional Redis connection string to enable pub/sub fan-out across multiple backend instances.
- `ELEVENLABS_API_KEY` — optional voice synthesis key for commentary playback (falls back to `edge-tts` when unset).

### 2. Frontend (`http://localhost:3000`)
```powershell
npm install --prefix frontend
npm run dev --prefix frontend
```

### 3. Tests & Load Check
```powershell
# Unit & contract tests (auth, roles, sequenced balls, predictions, chat, AI guardrails, innings summary)
npm test --prefix backend

# 50-client WebSocket fan-out + reconnect replay test (with backend running on :4000)
node backend/scripts/ws-load-test.mjs
```

### Multi-Instance WebSocket Scaling (Redis Pub/Sub)
Start two backend instances pointing at the same `REDIS_URL`:
```powershell
$env:REDIS_URL="redis://127.0.0.1:6379"
$env:PORT="4000"; npm run start --prefix backend
# In a second terminal:
$env:REDIS_URL="redis://127.0.0.1:6379"
$env:PORT="4001"; npm run start --prefix backend
```
Balls published on either instance are fanned out via Redis channel `krikbuzz:events` to WebSocket clients connected to both instances.

## Demo Accounts
- **Admin**: `admin@krikbuzz.live` / `admin123` (allowed to call `POST /api/matches/:id/simulate`)
- **Fan**: `fan@krikbuzz.live` / `fan123` (or register via `POST /api/auth/signup`)

## API Contract

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (role: `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/matches` | Public | Lists active, upcoming, and archived matches (including `demo`) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls: [...] }` with every ball strictly after `seq`, in order |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls after `seq`, then streams live `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where bucket is `0-5`, `6-10`, or `11+`. Locked once over starts; 1 per fan per over; scored `+10` exact / `+3` adjacent |
| `GET /api/matches/:id/leaderboard` | Public | Returns `{ leaderboard: [...] }` ordered by points |
| `POST /api/matches/:id/chat` | Bearer | `{ text }`. Rate limited to **5 messages / 10s** (`429`). Moderated against abuse (`422`) |
| `POST /api/matches/:id/ask` | Public | `{ question }` → `{ answer }`, grounded in stored DB records only |
| `POST /api/matches/:id/simulate` | Admin | Advances match by one official delivery (`401` unauthenticated, `403` for `fan`) |

## Requirements Coverage
- **M1 Auth & roles**: JWT signup/login; `fan` and `admin` enforced server-side.
- **M2 Live feed**: Every delivery persisted with monotonic integer `seq`; exact runs, wickets, legal-ball overs, and run rate.
- **M3 Realtime**: WebSocket fan-out `< 1s` (verified with 50 concurrent clients) + ordered `?since=<seq>` catch-up on reconnect.
- **M4 Predictions**: Bucket prediction (`0-5`, `6-10`, `11+`), locked at over start, one per fan per over, auto-scored (`+10` / `+3`), live leaderboard.
- **M5 Fan chat**: Realtime match chat, `5` messages / `10s` rate limit (`429`), abuse moderation (`422`).
- **M6 AI**: Non-blocking per-ball commentary + grounded "Ask the match" that refuses unrecorded questions.
- **M7 Product quality**: Responsive mobile layout, loading/empty/error states, keyboard focus rings, ARIA labels.
- **G1 Redis pub/sub**: Implemented in `backend/src/wsHub.ts` via `ioredis` when `REDIS_URL` is configured.
- **G2 Innings summary**: 3-highlight summary generated when an innings ends (`innings_summaries` table).
- **Bonus**: Browser push notifications for wickets, offline PWA scorecard (`manifest.webmanifest` + `sw.js` + `localStorage` fallback), and Web Speech API voice input for "Ask the match".

## Walkthrough Notes

### 1. How a reconnecting fan gets missed balls
Every ball stored in SQLite gets an increasing integer `seq`. The client tracks the highest `seq` it has processed per match. On reconnect, it opens `WS /ws?matchId=<id>&since=<lastSeq>`. The server queries all balls with `seq > lastSeq` ordered ascending, sends them first, and then attaches the socket to live fan-out so no delivery is skipped or duplicated.

### 2. How the app stops the AI from inventing stats
Before answering `POST /api/matches/:id/ask`, the backend calculates exact batting, bowling, score, and phase totals directly from the database (`balls` table). When a question asks for data outside the recorded match (for example, tomorrow's weather), it refuses explicitly instead of guessing. Per-ball commentary is generated asynchronously so it never blocks the live score feed.

### 3. What breaks first at 100,000 concurrent fans
1. **Single-node WebSocket fan-out & file descriptors**: One Node process broadcasting JSON to 100k sockets saturates CPU, RAM, and event-loop latency. Fix: put multiple stateless WS pods behind a load balancer using Redis pub/sub (`G1`) or a managed pub/sub layer, and serialize each ball JSON string once per tick.
2. **SQLite write lock**: SQLite handles local single-writer throughput well, but concurrent chat, predictions, and ingestion at 100k-fan scale need Postgres (or partitioned write services) with indexed reads.
3. **In-memory rate limiting & hot reads**: Move the 5-msg/10s chat limiter to Redis so limits hold across pods, and cache read-heavy scorecard/leaderboard responses briefly at the edge/CDN.
