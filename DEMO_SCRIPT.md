# Krikbuzz Live — 2-Minute Judge Demo Script

## 30-Second Pitch
India watches cricket on its phone—every delay or dropped connection costs the moment. **Krikbuzz Live** pushes every delivery to every connected screen in under a second (`3ms` measured across 50 WebSocket clients), replays any missed balls in exact `seq` order after a network drop, and pairs live scoring with over predictions, moderated fan chat (`422` abuse blocks & `5/10s` rate limits), audio commentary, and grounded Q&A that never invents stats.

---

## 2-Minute Timed Demo Flow

### 0:00 – 0:25 | Home & Live Match Entry
- Open **http://localhost:3000**.
- Point out the live featured match card, balanced 6-card `Matches` grid (`All / Live / Results`), and interactive 3D Wagon Wheel.
- Click **Live Sim** (or **Open Match Centre**) to enter `demo` (`Chennai Titans vs Mumbai Strikers`).

### 0:25 – 0:55 | Sub-Second Live Feed & Reconnect Catch-Up (`M2`, `M3`)
- Watch deliveries land automatically every `2.5s` (`LIVE · #seq` in the header, `THIS OVER`, Ball-by-Ball feed, and Wagon Wheel).
- Explain **reconnect catch-up**: every ball has an increasing integer `seq`; reconnecting opens `WS /ws?matchId=demo&since=<lastSeq>` so missed balls replay in order before live balls resume.
- *(Optional CLI proof)* Run `npm run test:load --prefix backend` to show **50/50 clients receiving a live ball in ~3ms + exact replay**.

### 0:55 – 1:25 | Predictions & Moderated Fan Chat (`M4`, `M5`)
- Sign in (`fan@krikbuzz.live` / `fan123` or sign up).
- In **Predict**, lock a bucket (`0-5`, `6-10`, or `11+`) for the **next** over; show that the active over is locked and double predictions are blocked (`409`).
- In **Chat**, send a clean chant (live broadcast), then send an abusive line to show server-side **HTTP 422** blocking (and 6 rapid messages hitting the **5/10s** rate limit).

### 1:25 – 1:50 | Grounded "Ask the Match" & Audio (`M6`, `Bonus`)
- In **Ask**, click **"Who is the top scorer?"** → returns exact runs/balls/SR from SQLite `balls`.
- Click **"What is the weather forecast tomorrow?"** → explicitly refuses instead of inventing data.
- Toggle **Listen: Highlights** (or **Voice Mic** in Ask) to demo live commentary & voice Q&A.

### 1:50 – 2:00 | Wrap-Up & Engineering Proof
- Show `npm test --prefix backend` (`5/5` pass) and `README.md` (API contract, `G1` Redis pub/sub scaling, and `100k` fan bottleneck analysis).

---

## Fallback Plan During Demo
- **No external LLM key**: Deterministic grounded engine automatically handles per-ball commentary, `422` chat moderation, and DB-grounded `ask` answers + refusals.
- **Offline / flaky Wi-Fi**: Service worker (`sw.js`) + `localStorage` fallback keeps the latest scorecard readable offline.
