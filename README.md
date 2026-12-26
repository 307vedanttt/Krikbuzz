# Krikbuzz Live (`क्रिकबज़`)

Real-time cricket match centre engineered for sub-second fan synchronization, lossless reconnect replay, grounded AI commentary/Q&A, over-by-over predictions, and moderated live fan chat.

- **Live Frontend (Vercel):** https://kribuzz.vercel.app
- **Repository:** https://github.com/307vedanttt/Krikbuzz
- **Demo Script:** [DEMO_SCRIPT.md](DEMO_SCRIPT.md)
- **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Env Templates:** [backend/.env.example](backend/.env.example) · [frontend/.env.example](frontend/.env.example)

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 15, React 19, Tailwind CSS v3, GSAP (JavaScript / JSX) |
| **Backend** | Node.js 24, Express 4, `ws` native WebSockets (JavaScript ESM) |
| **Storage** | SQLite (`node:sqlite`, WAL mode) with WAL-safe backup script |
| **Scaling (Optional)** | Redis Pub/Sub (`ioredis`) for multi-instance WebSocket fan-out |
| **AI & Moderation** | OpenAI-compatible LLM endpoint (optional) with deterministic, grounded fallbacks |
| **Deployment** | Frontend on **Vercel**, Backend container via **Docker / Render** (`render.yaml`) |

---

## Architecture

```text
                 ┌─────────────────────────────┐
                 │   Next.js 15 Web Client     │
                 │   (PWA · Offline Scorecard) │
                 └──────────────┬──────────────┘
                    HTTPS / API │  ▲ WS /ws?matchId=<id>&since=<seq>
                                ▼  │
┌──────────────────────────────────────────────────────────┐
│                 Node.js Express + ws Hub                 │
│  • Auth & RBAC (JWT, fan / admin)                        │
│  • Security Headers · x-request-id · Auth Rate Limit     │
│  • Chat Rate Limit (5 / 10s) · Abuse Moderation (422)    │
│  • Grounded AI Commentary & "Ask the Match"              │
│  • Always-Live Demo Simulator (id: demo, < 3s loop)      │
│  • GET /api/metrics (p50 / p95 / avg latency, errors)    │
└───────────────────┬──────────────────────┬───────────────┘
                    ▼                      ▼
           ┌─────────────────┐    ┌──────────────────┐
           │ SQLite (WAL)    │    │ Redis Pub/Sub    │
           │ users · balls   │    │ (Optional G1)    │
           │ predictions     │    │ multi-instance   │
           │ chat · summaries│    │ WS fan-out       │
           └─────────────────┘    └──────────────────┘
```

---

## Repository Structure

```text
.
├── backend/
│   ├── src/
│   │   ├── app.js              # Express routes, security headers, logging, metrics, rate limits
│   │   ├── server.js           # HTTP/WS entrypoint, demo simulator & live feeds bootstrap
│   │   ├── db.js               # SQLite schema & migrations (node:sqlite)
│   │   ├── auth.js             # bcryptjs password hashing, JWT sign/verify, RBAC guards
│   │   ├── wsHub.js            # WebSocket room fan-out, ordered replay & Redis Pub/Sub
│   │   ├── matchEngine.js      # Ball ingestion, monotonic seq, legal-ball scoring & summaries
│   │   ├── ai.js               # Grounded commentary, Q&A guardrails & chat moderation
│   │   ├── liveFeeds.js        # Optional external scorecard & RSS sync with caching/backoff
│   │   ├── playerStats.js      # Indexed player stats lookup
│   │   └── exchangeFantasy.js  # Virtual exchange & fantasy leaderboard logic
│   ├── scripts/
│   │   ├── ws-load-test.mjs    # 50-client WS fan-out + reconnect replay verifier
│   │   ├── backup-db.mjs       # Consistent SQLite VACUUM INTO backup (retains latest 10)
│   │   └── tts.py              # Optional edge-tts neural commentary synthesis
│   ├── test/api.test.js        # End-to-end contract & unit test suite
│   ├── Dockerfile              # node:24-slim production container image
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── app/                # Next.js App Router (page.jsx, layout.jsx, error.jsx)
│   │   ├── components/         # HomeShowcase, MatchCentre, ScoreboardHero, ScorecardPanel, BrandLogo, etc.
│   │   └── lib/                # API/WS URL helper (api.js), team metadata & formatters (teamMeta.js)
│   ├── public/                 # PWA manifest, service worker, brand icons & assets
│   └── package.json
├── render.yaml                 # One-click Render Blueprint for backend container
├── DEMO_SCRIPT.md              # 30s pitch, 2-minute timed demo script & fallback plan
└── README.md
```

---

## Quick Start (Local Development)

### 1. Backend (`http://localhost:4000`)

```powershell
npm install --prefix backend
npm run dev --prefix backend
```

### 2. Frontend (`http://localhost:3000`)

```powershell
npm install --prefix frontend
npm run dev --prefix frontend
```

### Demo Accounts

| Role | Email | Password | Permissions |
| --- | --- | --- | --- |
| **Admin** | `admin@krikbuzz.live` | `admin123` | Full access including `POST /api/matches/:id/simulate` |
| **Fan** | `fan@krikbuzz.live` | `fan123` | Predictions, chat, ask, leaderboard (or sign up a new account) |

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP & WebSocket server port |
| `DB_PATH` | `./data/krikbuzz.db` | SQLite database file path |
| `JWT_SECRET` | dev fallback | Signing secret for Bearer JWTs (**set a strong random value in production**) |
| `DEMO_BALL_INTERVAL_MS` | `2500` | Ball interval for the looping `demo` match (kept under `3000 ms`) |
| `LLM_API_KEY` | *(unset)* | Optional OpenAI-compatible key (OpenAI, Groq, OpenRouter, Gemini) |
| `LLM_BASE_URL` | *(unset)* | Optional base URL for OpenAI-compatible LLM endpoint |
| `LLM_MODEL` | *(unset)* | Optional model ID for commentary/Q&A phrasing |
| `CRICAPI_KEY` | *(unset)* | Optional external cricket API key (cached with quota backoff) |
| `REDIS_URL` | *(unset)* | Optional Redis URL enabling multi-instance WebSocket fan-out |
| `ELEVENLABS_API_KEY` | *(unset)* | Optional voice synthesis key (falls back to `edge-tts` / browser speech) |

### Frontend (`frontend/.env.local` or Vercel Environment Variables)

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Base URL of the backend API (`https://...` automatically derives `wss://.../ws`) |
| `NEXT_PUBLIC_WS_URL` | *(derived)* | Optional explicit WebSocket endpoint override |

---

## API Contract

| Method & Path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | Public | Health check → `{ "status": "ok" }` |
| `GET /api/metrics` | Public | Runtime observability → `{ uptimeSec, totalRequests, errorCount, p50Ms, p95Ms, avgMs, sampleSize, wsClients }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `201 { token, user }` (role: `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `200 { token, user }` (rate limited `20 req / 60s` → `429`) |
| `GET /api/matches` | Public | Lists live, upcoming, and archived matches (including `demo`) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls: [...] }` with every ball strictly after `seq`, in ascending order |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays every missed ball after `seq`, then streams live `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`). Locked at over start; 1 per fan per over; `+10` exact / `+3` adjacent |
| `GET /api/matches/:id/leaderboard` | Public | Returns `{ leaderboard: [...] }` ordered by points |
| `POST /api/matches/:id/chat` | Bearer | `{ text }`. Rate limited to **5 messages / 10s** (`429`); abuse blocked (`422`) |
| `POST /api/matches/:id/ask` | Public | `{ question }` → `{ answer }`, strictly grounded in stored DB records |
| `POST /api/matches/:id/simulate` | Admin | Advances match by one official delivery (`401` unauthenticated, `403` for `fan`) |

---

## Production Hardening

- **HTTP Security Headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `x-powered-by` disabled.
- **Observability**: `x-request-id` correlation header, structured JSON logs for non-health `4xx`/`5xx` requests, and bounded 500-sample `p50` / `p95` latency metrics at `GET /api/metrics`.
- **Rate Limiting**: Sliding-window limiters on both chat (`5 / 10s` per user) and auth (`20 / 60s` per IP).
- **Database Backups**: `npm run backup --prefix backend` runs a WAL-safe `VACUUM INTO` snapshot to `backend/data/backups/` and retains the latest 10 backups.
- **Frontend Recovery**: Editorial Next.js error boundary ([frontend/src/app/error.jsx](frontend/src/app/error.jsx)) with one-click retry and home navigation.
- **Secrets Hygiene**: `.env`, `.env.*`, `backend/data/backups/`, and SQLite WAL/SHM runtime files are gitignored; zero API keys are committed or bundled client-side.

---

## Testing & Verification

```powershell
# Run API contract & unit tests (5/5 passing)
npm test --prefix backend

# Run 50-client WebSocket fan-out + reconnect replay test (with backend running on :4000)
npm run test:load --prefix backend

# Create a consistent SQLite backup snapshot
npm run backup --prefix backend

# Build production frontend bundle
npm run build --prefix frontend
```

Verified benchmark results:
- **Backend contract suite**: `5/5` passed (`auth`, `roles`, `sequenced balls`, `predictions`, `chat rate-limit & moderation`, `AI guardrails`, `innings summary`, `virtual exchange & fantasy`).
- **WebSocket load test**: `50/50` concurrent clients received live deliveries within `3–4 ms` max spread (`< 1000 ms` target) and `3/3` ordered replay balls on reconnect.

### Multi-Instance WebSocket Scaling (Redis Pub/Sub)

```powershell
$env:REDIS_URL="redis://127.0.0.1:6379"
$env:PORT="4000"; npm run start --prefix backend

# Second instance in another terminal:
$env:REDIS_URL="redis://127.0.0.1:6379"
$env:PORT="4001"; npm run start --prefix backend
```

Events broadcast on either instance propagate across Redis channel `krikbuzz:events` to WebSocket clients connected to both instances.

---

## Deployment

Because the backend maintains a persistent **WebSocket hub**, an **always-live `demo` simulator loop**, and **SQLite**, deploy the frontend and backend separately:

1. **Frontend → Vercel** (live at https://kribuzz.vercel.app)
   - Import `307vedanttt/Krikbuzz` on Vercel.
   - Set **Root Directory** to `frontend` (Framework: **Next.js**).
   - Add environment variable `NEXT_PUBLIC_API_URL=https://<your-backend-url>` (no trailing slash — `wss://.../ws` derives automatically).
2. **Backend → Render** (one-click via [render.yaml](render.yaml))
   - Open Render → **New +** → **Blueprint** → connect `307vedanttt/Krikbuzz`.
   - Render builds [backend/Dockerfile](backend/Dockerfile) (`node:24-slim`), auto-generates `JWT_SECRET`, and monitors `/api/health`.
   - Optionally configure `CRICAPI_KEY`, `LLM_API_KEY`, and `REDIS_URL` in Render's environment settings.
   - *Note:* Attach a persistent disk on Render if you want SQLite accounts/chat to persist across container redeploys (the `demo` match automatically re-seeds on startup).

---

## Requirements Coverage

| ID | Requirement | Status |
| --- | --- | --- |
| **M1** | Auth & server-enforced roles (`fan`, `admin`) | Implemented |
| **M2** | Sequenced ball feed, exact runs/wickets/legal-ball overs & run rate | Implemented |
| **M3** | `< 1s` WebSocket fan-out + ordered `?since=<seq>` reconnect replay | Implemented & load-tested (`50` clients) |
| **M4** | Over predictions (`0-5`, `6-10`, `11+`), locked at over start, `+10` / `+3`, live leaderboard | Implemented |
| **M5** | Realtime fan chat, `5 / 10s` rate limit (`429`), abuse moderation (`422`) | Implemented |
| **M6** | Non-blocking per-ball commentary + grounded "Ask the match" with refusal guardrails | Implemented |
| **M7** | Responsive mobile UI, loading/empty/error states, keyboard & screen-reader basics | Implemented |
| **G1** | Redis Pub/Sub multi-instance WebSocket hub (`backend/src/wsHub.js`) | Implemented (requires `REDIS_URL`) |
| **G2** | AI innings summary with 3 highlights (`innings_summaries` table) | Implemented |
| **Bonus** | Push notifications for wickets, offline PWA scorecard, voice "Ask the match" | Implemented |

---

## Walkthrough Q&A

### 1. How does a reconnecting fan get missed balls?
Every delivery persisted in SQLite receives a monotonically increasing integer `seq`. The client stores the highest `seq` processed per match. On reconnect, it opens `WS /ws?matchId=<id>&since=<lastSeq>`. The server queries all deliveries with `seq > lastSeq` ordered ascending, sends them first, and buffers any concurrent live deliveries until replay finishes so zero balls are dropped or duplicated.

### 2. How do you stop the AI from inventing stats?
Before answering `POST /api/matches/:id/ask`, the backend computes exact batting, bowling, score, and phase figures directly from the `balls` table. Questions outside stored match data (such as tomorrow's weather or unrecorded career stats) are explicitly refused rather than guessed. Per-ball commentary is generated asynchronously so it never blocks the live scoreboard feed.

### 3. What breaks first at 100,000 concurrent fans?
1. **Single-node WebSocket fan-out & memory**: One Node process broadcasting JSON to 100k sockets saturates CPU, RAM, and file descriptors. Fix: horizontally scale stateless WS pods behind a load balancer using Redis Pub/Sub (`G1`), serializing each ball payload once per tick.
2. **SQLite single-writer lock**: High concurrent chat/prediction writes at 100k-fan scale require Postgres (or partitioned write services) with indexed reads.
3. **In-memory rate limiting & hot reads**: Move the chat/auth rate limiters to Redis so limits remain consistent across pods, and edge-cache read-heavy scorecard/leaderboard responses briefly.

---

## AI Usage Log

Honest log of how AI tools were used while building **Krikbuzz Live**:

- **Coding & Architecture Assistance**: Used Antigravity (AI coding assistant) for iterative scaffolding, TypeScript → JavaScript conversion, UI/UX layout refinements, production hardening (security headers, request metrics, auth rate limit, backup script, error boundary), and documentation drafting (`README.md`, `ARCHITECTURE.md`, `DEMO_SCRIPT.md`).
- **Visual Assets**: Generated custom stadium hero backdrop imagery for the Home showcase.
- **Runtime AI Features in the App**:
  - Live commentary phrasing & "Ask the match" Q&A support any OpenAI-compatible LLM (`LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`), paired with deterministic, database-grounded fallbacks that compute every stat directly from SQLite and refuse unrecorded questions.
  - Chat moderation checks messages before persistence/broadcast (`HTTP 422` on abusive content) with local keyword guardrails and optional LLM moderation.
- **Human Verification**: All API contract tests (`5/5`), the `50`-client WebSocket load test (`3–4 ms` spread), SQLite backup script, frontend production build, git secret scan, and live Vercel deployment (`https://kribuzz.vercel.app`) were executed and verified directly.
