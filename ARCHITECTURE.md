# Krikbuzz Live — Architecture

This document describes the system design, data model, realtime delivery protocol, AI grounding pipeline, and engineering trade-offs for **Krikbuzz Live**.

---

## 1. System Diagram

```mermaid
flowchart TB
  subgraph Client["Next.js 15 Client (Vercel · PWA)"]
    UI["Match Centre UI\nScoreboard · 3D Wagon Wheel\nPredictions · Chat · Ask AI"]
    SW["Service Worker & localStorage\n(Offline Scorecard Cache)"]
  end

  subgraph Backend["Node.js Express + ws Hub (Docker / Render)"]
    API["REST API\nAuth · Matches · Predictions\nChat · Ask · Metrics"]
    SEC["Middleware\nSecurity Headers · x-request-id\nAuth Rate Limit (20/min)\nChat Rate Limit (5/10s)"]
    ENG["MatchEngine\nMonotonic seq · Legal-ball scoring\nDemo Loop (id: demo, < 3s)"]
    HUB["WebSocket Hub (/ws)\nRoom fan-out · ?since=<seq> replay\nBuffer-until-ready"]
    AI["AI & Moderation Layer\nGrounded Q&A · Non-blocking commentary\nLocal + Optional LLM"]
  end

  subgraph Data["Persistence & Scaling"]
    DB[("SQLite (node:sqlite, WAL)\nusers · matches · balls\npredictions · chat_messages\ninnings_summaries")]
    REDIS[("Redis Pub/Sub (Optional G1)\nChannel: krikbuzz:events")]
  end

  UI <-->|"HTTPS JSON"| API
  UI <-->|"WSS /ws?matchId&since"| HUB
  UI --- SW
  API --> SEC --> ENG
  ENG --> DB
  ENG --> AI
  ENG --> HUB
  HUB <-->|"Optional multi-instance"| REDIS
  AI --> DB
```

---

## 2. Reconnect Replay Protocol (`?since=<seq>`)

```mermaid
sequenceDiagram
  participant C as Client
  participant WS as wsHub (/ws)
  participant DB as SQLite (balls)

  C->>WS: Connect /ws?matchId=demo&since=42
  WS->>WS: Register client (ready=false, buffer=[])
  WS->>DB: SELECT * FROM balls WHERE match_id='demo' AND seq > 42 ORDER BY seq ASC
  DB-->>WS: Balls 43, 44, 45
  WS-->>C: Send ball 43, 44, 45 (ordered)
  WS->>WS: Flush buffered live balls with seq > 45
  WS->>WS: Set ready=true
  WS-->>C: Stream live ball 46, 47, ...
```

Key invariant: every client tracks the highest `seq` it has processed. Because `wsHub` buffers incoming live events while querying missed deliveries from SQLite and deduplicates using `event.seq <= client.lastSentSeq`, reconnecting clients never skip or duplicate a ball.

---

## 3. Data Model (SQLite, WAL mode)

Defined in [backend/src/db.js](backend/src/db.js).

### Core Match & Realtime Tables

| Table | Key Columns | Constraints / Indexes |
| --- | --- | --- |
| `users` | `id`, `email`, `name`, `password_hash`, `role`, `created_at` | `email UNIQUE`; `role CHECK IN ('fan','admin')` |
| `matches` | `id`, `title`, `team_a`, `team_b`, `venue`, `format`, `source`, `status`, `innings`, `max_overs`, `cycle_number`, `target`, `striker`, `non_striker`, `bowler` | `id PRIMARY KEY`; `status CHECK IN ('upcoming','active','completed')` |
| `balls` | `id`, `match_id`, `seq`, `cycle_number`, `innings`, `over_num`, `ball_in_over`, `legal_ball`, `runs`, `extras`, `extras_type`, `wicket`, `wicket_type`, `shot_zone`, `batter`, `non_striker`, `bowler`, `commentary` | `UNIQUE(match_id, seq)`; `idx_balls_match_seq`; `idx_balls_match_cycle_innings` |
| `predictions` | `id`, `user_id`, `match_id`, `cycle_number`, `innings`, `over_num`, `bucket`, `points`, `scored` | `bucket CHECK IN ('0-5','6-10','11+')`; `UNIQUE(user_id, match_id, cycle_number, innings, over_num)` |
| `chat_messages` | `id`, `match_id`, `user_id`, `user_name`, `user_role`, `text`, `created_at` | `idx_chat_match(match_id, id)` |
| `innings_summaries` | `id`, `match_id`, `cycle_number`, `innings`, `highlights_json` | `UNIQUE(match_id, cycle_number, innings)` |

### Supporting & Feature Tables

| Table | Purpose |
| --- | --- |
| `live_world_scores` | Cached RSS/world match scores |
| `cricapi_cache` | API response cache with quota backoff |
| `player_profiles` | Cached player bio & career stats |
| `wallets` | Virtual balance for exchange mode (default `10000`) |
| `exchange_bets` | Open/settled back/lay bets (`idx_exchange_bets_match_open`, `idx_exchange_bets_user`) |
| `fantasy_teams` | User fantasy XI selections per match cycle |

---

## 4. AI Grounding & Safety Pipeline

1. **Non-blocking per-ball commentary**: Delivery persistence and WebSocket broadcast happen immediately; commentary phrasing is attached without blocking the live score feed.
2. **Grounded "Ask the Match" (`POST /api/matches/:id/ask`)**:
   - Computes exact totals (score, wickets, overs, run rate, top scorer, top bowler, recent overs, phase breakdowns) directly from the `balls` table first.
   - Refuses questions outside the stored dataset (e.g., weather forecasts or unrecorded stats) rather than hallucinating numbers.
   - When `LLM_API_KEY` is unset, deterministic grounded templates handle responses with zero invented values.
3. **Chat Moderation (`POST /api/matches/:id/chat`)**:
   - Sliding-window rate limit: `5 messages / 10 seconds` per user (`HTTP 429`).
   - Abuse filter blocks profane/abusive content (`HTTP 422`) before persisting or broadcasting.

---

## 5. Key Engineering Trade-offs

| Decision | Trade-off | Rationale |
| --- | --- | --- |
| **SQLite (`node:sqlite`, WAL)** over Postgres | Single-writer lock limits very high concurrent write scale | Zero external DB setup, instant local/container startup, fast indexed reads, and atomic `VACUUM INTO` backups (`npm run backup`) |
| **Native `ws`** over Socket.IO | Manual room management & reconnect logic | Lower framing overhead, direct adherence to `/ws?matchId=<id>&since=<seq>` contract, and predictable memory footprint (`3–4 ms` spread at `50` clients) |
| **Optional Redis Pub/Sub (`ioredis`)** | In-memory broadcast when `REDIS_URL` is unset | Seamless single-instance dev/demo plus drop-in multi-instance horizontal scaling when `REDIS_URL` is provided |
| **In-memory rate limit buckets** | Not shared across multiple pods without Redis | Zero latency and zero extra dependencies for single-instance deployment; straightforward to move to Redis at scale |
| **Deterministic AI fallback** | Less varied prose when `LLM_API_KEY` is blank | Guarantees zero hallucinated numbers, zero external API failures during live demos, and sub-10ms response times |
| **Split hosting (Vercel + Render)** | Two deployment dashboards instead of one | Next.js frontend benefits from Vercel CDN/edge caching while the stateful WebSocket + SQLite + `demo` simulator runs on a persistent Docker container |

---

## 6. What Breaks First at 100,000 Concurrent Fans

1. **Single-node WebSocket fan-out**: One Node process saturates CPU, RAM, and file descriptors broadcasting JSON to 100k sockets. **Mitigation**: Scale stateless WS pods behind a load balancer backed by Redis Pub/Sub (`G1`), serializing each ball payload once per tick.
2. **SQLite single-writer lock**: Concurrent chat writes, prediction submissions, and ball ingestion outgrow a single SQLite file. **Mitigation**: Migrate hot write tables to Postgres with read replicas.
3. **In-memory rate limiting & hot reads**: Move chat (`5/10s`) and auth (`20/60s`) limiters to Redis and edge-cache read-heavy scorecard/leaderboard endpoints briefly.
