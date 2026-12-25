import WebSocket from 'ws';

const BASE_HTTP = process.env.API_URL || 'http://localhost:4000';
const BASE_WS = BASE_HTTP.replace(/^http/, 'ws');
const MATCH_ID = process.env.MATCH_ID || 'demo';
const CLIENT_COUNT = Number(process.env.CLIENTS || 50);
const REPLAY_GAP = 3;

async function main() {
  const matchRes = await fetch(`${BASE_HTTP}/api/matches/${MATCH_ID}`);
  if (!matchRes.ok) {
    throw new Error(`Failed to fetch match "${MATCH_ID}": HTTP ${matchRes.status}`);
  }
  const payload = await matchRes.json();
  const match = payload.match || payload;
  const baseSeq = match.lastSeq ?? 0;
  const since = Math.max(0, baseSeq - REPLAY_GAP);

  console.log(`Opening ${CLIENT_COUNT} WebSocket clients on /ws?matchId=${MATCH_ID}&since=${since} ...`);

  const sockets = [];
  const replayReceived = new Array(CLIENT_COUNT).fill(0);
  const firstSeenAt = new Map();
  const spreadBySeq = new Map();

  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, idx) =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(`${BASE_WS}/ws?matchId=${MATCH_ID}&since=${since}`);
        sockets.push(ws);

        ws.on('open', resolve);
        ws.on('error', reject);
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString());
          if (msg.type !== 'ball' || typeof msg.seq !== 'number') return;

          if (msg.seq <= baseSeq) {
            replayReceived[idx] += 1;
            return;
          }

          const now = Date.now();
          if (!firstSeenAt.has(msg.seq)) {
            firstSeenAt.set(msg.seq, now);
            spreadBySeq.set(msg.seq, []);
          }
          spreadBySeq.get(msg.seq).push(now - firstSeenAt.get(msg.seq));
        });
      })
    )
  );

  // Wait up to 6s for a new live ball to reach every connected client
  const deadline = Date.now() + 6000;
  let completedSeq = null;
  while (Date.now() < deadline && completedSeq === null) {
    for (const [seq, delays] of spreadBySeq.entries()) {
      if (delays.length === CLIENT_COUNT) {
        completedSeq = seq;
        break;
      }
    }
    if (completedSeq === null) {
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  for (const ws of sockets) {
    ws.close();
  }

  if (completedSeq === null) {
    throw new Error(`Timed out waiting for all ${CLIENT_COUNT} clients to receive a live ball.`);
  }

  const delays = spreadBySeq.get(completedSeq);
  const maxSpreadMs = Math.max(...delays);
  const minReplay = Math.min(...replayReceived);

  console.log(`Live ball #${completedSeq}: ${delays.length}/${CLIENT_COUNT} clients received`);
  console.log(`Max fan-out spread: ${maxSpreadMs}ms (target: < 1000ms)`);
  console.log(`Min replay balls received per client: ${minReplay} (expected: ${baseSeq - since})`);

  if (maxSpreadMs > 1000) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
