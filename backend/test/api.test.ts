import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createApp, type AppContext } from '../src/app.js';
import { parseCricinfoRssXml } from '../src/liveFeeds.js';

async function startTestServer(): Promise<{ ctx: AppContext; baseUrl: string; wsUrl: string }> {
  const ctx = createApp({ dbPath: ':memory:', startDemo: false });
  await new Promise<void>((resolve) => {
    ctx.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = ctx.server.address();
  assert(addr && typeof addr === 'object');
  return {
    ctx,
    baseUrl: `http://127.0.0.1:${addr.port}`,
    wsUrl: `ws://127.0.0.1:${addr.port}/ws`,
  };
}

async function api(baseUrl: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const body = await res.json();
  return { status: res.status, body };
}

test('Krikbuzz Live backend satisfies M1-M6 and G2 contract', async () => {
  const { ctx, baseUrl, wsUrl } = await startTestServer();

  try {
    // 1. Health check & multi-match seeds
    const health = await api(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.body, { status: 'ok' });

    const matchesRes = await api(baseUrl, '/api/matches');
    assert.equal(matchesRes.status, 200);
    assert.ok(matchesRes.body.matches.length >= 1);

    // 2. M1: Signup fan + Login admin + Role enforcement on simulate
    const signup = await api(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: 'viratfan@example.com',
        password: 'password123',
        name: 'Virat Fan',
      }),
    });
    assert.equal(signup.status, 201);
    assert.equal(signup.body.user.role, 'fan');
    const fanToken = signup.body.token as string;

    const adminLogin = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'admin123' }),
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.user.role, 'admin');
    const adminToken = adminLogin.body.token as string;

    const unauthSim = await api(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      body: JSON.stringify({ runs: 4 }),
    });
    assert.equal(unauthSim.status, 401);

    const fanSim = await api(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ runs: 4 }),
    });
    assert.equal(fanSim.status, 403);

    // 3. M2: Simulate 6 balls for over 1 (admin) and verify seq + scoreboard
    const over1Runs = [1, 4, 0, 6, 2, 1];
    for (const r of over1Runs) {
      const sim = await api(baseUrl, '/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ runs: r, batter: 'R. Sharma', bowler: 'D. Chahar' }),
      });
      assert.equal(sim.status, 201);
    }

    const ballsRes = await api(baseUrl, '/api/matches/demo/balls?since=2');
    assert.equal(ballsRes.status, 200);
    assert.equal(ballsRes.body.balls.length, 4);
    assert.deepEqual(
      ballsRes.body.balls.map((b: { seq: number }) => b.seq),
      [3, 4, 5, 6]
    );

    const demoMatch = await api(baseUrl, '/api/matches/demo');
    assert.equal(demoMatch.status, 200);
    assert.equal(demoMatch.body.match.runs, 14);
    assert.equal(demoMatch.body.match.overs, '1.0');

    // 4. M3: WebSocket catch-up from since=4 + live ball delivery
    const receivedSeqs: number[] = [];
    const ws = new WebSocket(`${wsUrl}?matchId=demo&since=4`);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        receivedSeqs.push(msg.seq);
      }
    });
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => resolve());
      ws.on('error', (err) => reject(err));
    });

    await new Promise((r) => setTimeout(r, 80));
    assert.deepEqual(receivedSeqs, [5, 6]);

    // 5. M4: Predictions - locked for over 1, accepted for over 2, duplicate rejected, scored on over end
    const lockedPred = await api(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '11+' }),
    });
    assert.equal(lockedPred.status, 409);

    const validPred = await api(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    assert.equal(validPred.status, 201);

    const dupPred = await api(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '11+' }),
    });
    assert.equal(dupPred.status, 409);

    for (const r of [1, 2, 1, 0, 4, 0]) {
      await api(baseUrl, '/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ runs: r, batter: 'S. Yadav', bowler: 'R. Jadeja' }),
      });
    }

    await new Promise((r) => setTimeout(r, 80));
    assert.deepEqual(receivedSeqs, [5, 6, 7, 8, 9, 10, 11, 12]);
    ws.close();

    const lb = await api(baseUrl, '/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.equal(lb.body.leaderboard[0].points, 10);
    assert.equal(lb.body.leaderboard[0].exactHits, 1);

    // 6. M5: Chat AI moderation (422) and rate limit (5 / 10s -> 429 on 6th)
    const abuse = await api(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'You are such an idiot scam!' }),
    });
    assert.equal(abuse.status, 422);

    for (let i = 1; i <= 5; i += 1) {
      const chatOk = await api(baseUrl, '/api/matches/demo/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ text: `Great shot #${i}!` }),
      });
      assert.equal(chatOk.status, 201);
    }

    const rateLimited = await api(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'One message too many' }),
    });
    assert.equal(rateLimited.status, 429);

    // 7. M6: Grounded Ask the Match + refusal on unanswerable question
    const askTop = await api(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'Who is the top scorer right now?' }),
    });
    assert.equal(askTop.status, 200);
    assert.match(askTop.body.answer, /R\. Sharma/);
    assert.match(askTop.body.answer, /14 runs/);

    const askRefuse = await api(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'What is the weather forecast tomorrow?' }),
    });
    assert.equal(askRefuse.status, 200);
    assert.match(askRefuse.body.answer, /don't have that information/i);

    // 8. G2: Complete remaining 3 overs of innings 1 -> verify 3-highlight summary
    for (let i = 0; i < 18; i += 1) {
      await api(baseUrl, '/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ runs: 1, batter: 'H. Pandya', bowler: 'M. Pathirana' }),
      });
    }
    await new Promise((r) => setTimeout(r, 80));

    const matchAfterInn1 = await api(baseUrl, '/api/matches/demo');
    assert.equal(matchAfterInn1.body.match.innings, 2);
    assert.equal(matchAfterInn1.body.match.target, 41);
    assert.equal(matchAfterInn1.body.match.highlights.length, 1);
    assert.equal(matchAfterInn1.body.match.highlights[0].highlights.length, 3);
  } finally {
    await ctx.shutdown();
  }
});

test('Real-world Cricket API: match creation, official scoring, strike rotation, maidens & scorecard', async () => {
  const { ctx, baseUrl } = await startTestServer();

  try {
    const adminLogin = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'admin123' }),
    });
    const adminToken = adminLogin.body.token as string;

    // Verify ESPNcricinfo RSS parser & /api/feeds/world endpoint
    const parsedRss = parseCricinfoRssXml(`
      <rss><channel>
        <item>
          <title>Adelaide Strikers 135/6 * v Sydney Thunder 133/9</title>
          <link>http://www.cricinfo.com/ci/engine/match/1545507.html?CMP=OTC-RSS</link>
          <description>Adelaide Strikers 135/6 * v Sydney Thunder 133/9</description>
        </item>
      </channel></rss>
    `);
    assert.equal(parsedRss.length, 1);
    assert.equal(parsedRss[0].matchId, '1545507');
    assert.equal(parsedRss[0].battingTeam, 'Adelaide Strikers');
    assert.equal(parsedRss[0].scoreA, '135/6');
    assert.equal(parsedRss[0].scoreB, '133/9');

    const worldRes = await api(baseUrl, '/api/feeds/world');
    assert.equal(worldRes.status, 200);
    assert.ok(Array.isArray(worldRes.body.scores));

    // Create a brand new T20 match as Admin
    const createRes = await api(baseUrl, '/api/matches', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        id: 'nz-pak-t20',
        teamA: 'New Zealand',
        teamB: 'Pakistan',
        venue: 'Eden Park, Auckland',
        format: 'T20',
        teamASquad: ['F. Allen', 'D. Conway', 'K. Williamson', 'D. Mitchell'],
        teamBSquad: ['B. Azam', 'M. Rizwan', 'S. Afridi', 'N. Shah'],
        startImmediately: true,
      }),
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.match.striker, 'F. Allen');
    assert.equal(createRes.body.match.nonStriker, 'D. Conway');

    // Score a maiden over (6 dot balls) -> verify maiden = 1 & end-of-over strike swap!
    for (let i = 0; i < 6; i += 1) {
      const scoreRes = await api(baseUrl, '/api/matches/nz-pak-t20/score', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ runs: 0 }),
      });
      assert.equal(scoreRes.status, 201);
    }

    const cardAfterMaiden = await api(baseUrl, '/api/matches/nz-pak-t20/scorecard');
    assert.equal(cardAfterMaiden.status, 200);
    assert.equal(cardAfterMaiden.body.match.striker, 'D. Conway');
    assert.equal(cardAfterMaiden.body.inningsCards[0].bowling[0].maidens, 1);

    // Score 1 run + caught wicket -> next batter K. Williamson enters
    await api(baseUrl, '/api/matches/nz-pak-t20/score', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runs: 1, shotZone: 'Cover' }),
    });
    const wktRes = await api(baseUrl, '/api/matches/nz-pak-t20/score', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        runs: 0,
        wicket: true,
        wicketType: 'caught',
        fielder: 'B. Azam',
      }),
    });
    assert.equal(wktRes.status, 201);
    assert.equal(wktRes.body.match.striker, 'K. Williamson');

    const finalCard = await api(baseUrl, '/api/matches/nz-pak-t20/scorecard');
    assert.equal(finalCard.body.inningsCards[0].fallOfWickets.length, 1);
    assert.match(finalCard.body.inningsCards[0].fallOfWickets[0].dismissal, /c B\. Azam b/);
  } finally {
    await ctx.shutdown();
  }
});
