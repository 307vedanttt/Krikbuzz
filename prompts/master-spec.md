# Krikbuzz Live — Master Build Specification

## Product Overview
Mobile-first real-time cricket match centre with sub-second ball updates, zero-drop sequence catch-up, over-by-over predictions, moderated fan chat, non-blocking AI commentary, and strictly data-grounded Q&A.

## Required HTTP & WebSocket Contract
- `GET /api/health` -> `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` -> `{ "token": "...", "user": { id, email, name, role } }`
- `POST /api/auth/login` `{ email, password }` -> `{ "token": "...", "user": { id, email, name, role } }`
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>` -> `{ "balls": [...] }` (ordered `seq > since`)
- `WS /ws?matchId=<id>&since=<seq>` -> JSON `{ "type": "ball", "seq": <int>, ... }` (replays missed balls `seq > since` in order before live stream)
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{ text }` (5 messages / 10s rate limit; AI moderation returns HTTP `422` when flagged)
- `POST /api/matches/:id/ask` `{ question }` -> `{ "answer": "...", "groundedFacts": [...] }`
- `POST /api/matches/:id/simulate` (admin only)

## Core & Good-to-Have Requirements
- **M1**: JWT authentication with `fan` and `admin` roles enforced server-side.
- **M2**: Ball sequence numbering (`seq`), legal ball overs tracking, runs, wickets, run rate.
- **M3**: WebSocket fan-out (<1s) + catch-up replay from `since` in exact order.
- **M4**: Over bucket predictions locked once the over begins, 1 per fan per over, scored `10` (exact) / `3` (adjacent), live leaderboard.
- **M5**: Realtime match chat with 5 msg / 10s rate limit and `422` abuse moderation.
- **M6**: Non-blocking async ball commentary + strictly database-grounded "Ask the match" Q&A.
- **M7**: Responsive mobile-first Next.js UI (375px–1440px), loading/empty/error states, accessibility, PWA offline scorecard cache, voice "Ask the match".
- **G1**: Optional Redis Pub/Sub adapter (`REDIS_URL`) for horizontal WS scaling.
- **G2**: AI 3-highlight innings summary broadcast on innings completion.
