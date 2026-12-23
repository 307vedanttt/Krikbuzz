# Krikbuzz Live

Real-time AI cricket match centre built with **Node.js + Express + WebSockets + SQLite (`node:sqlite`)** and **Next.js + Tailwind CSS**.

## Quick Start (Local)

1. **Start the Backend API + Live Demo Simulator (`http://localhost:4000`)**
   ```powershell
   npm run dev --prefix backend
   ```
   Optional environment variables (see `backend/.env.example`):
   - `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` for live OpenAI-compatible AI commentary, chat moderation, and Q&A phrasing (falls back cleanly to deterministic cricket logic when unset).
   - `REDIS_URL` for multi-instance WebSocket Pub/Sub fan-out (`G1`).

2. **Start the Frontend (`http://localhost:3000`)**
   ```powershell
   npm run dev --prefix frontend
   ```

3. **Run Backend Automated Tests**
   ```powershell
   npm test --prefix backend
   ```

## Demo Accounts
- **Admin**: `admin@krikbuzz.live` / `admin123` (unlocks `POST /api/matches/:id/simulate` controls)
- **Fan**: `fan@krikbuzz.live` / `fan123` (or sign up a new fan account)

## Automation & Claude ↔ Antigravity Sync
- **Claude Code → Antigravity**: `.claude/settings.json` + `.claude/hooks/sync-to-antigravity.cjs` mirrors every Claude turn to `.claude-sync/`, and `.agents/hooks.json` injects unseen turns into Antigravity automatically.
- **Pipeline & Mirror**: `automator.ps1` and `watch-sync.ps1` mirror the workspace to `D:\acciojob`.
