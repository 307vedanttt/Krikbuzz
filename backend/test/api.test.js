import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { parseCricinfoRssXml, reconcileMatchStatuses } from '../src/liveFeeds.js';
async function startTestServer() {
    const ctx = createApp({ dbPath: ':memory:', startDemo: false });
    await new Promise((resolve) => {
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
async function api(baseUrl, path, init = {}) {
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
        const fanToken = signup.body.token;
        const adminLogin = await api(baseUrl, '/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'admin123' }),
        });
        assert.equal(adminLogin.status, 200);
        assert.equal(adminLogin.body.user.role, 'admin');
        const adminToken = adminLogin.body.token;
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
        assert.deepEqual(ballsRes.body.balls.map((b) => b.seq), [3, 4, 5, 6]);
        const demoMatch = await api(baseUrl, '/api/matches/demo');
        assert.equal(demoMatch.status, 200);
        assert.equal(demoMatch.body.match.runs, 14);
        assert.equal(demoMatch.body.match.overs, '1.0');
        // 4. M3: WebSocket catch-up from since=4 + live ball delivery
        const receivedSeqs = [];
        const ws = new WebSocket(`${wsUrl}?matchId=demo&since=4`);
        ws.on('message', (raw) => {
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'ball') {
                receivedSeqs.push(msg.seq);
            }
        });
        await new Promise((resolve, reject) => {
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
    }
    finally {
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
        const adminToken = adminLogin.body.token;
        // Verify ESPNcricinfo RSS parser (both live chase & chase-completed ended detection) & /api/feeds/world
        const parsedRss = parseCricinfoRssXml(`
      <rss><channel>
        <item>
          <title>Adelaide Strikers 135/6 * v Sydney Thunder 133/9</title>
          <link>http://www.cricinfo.com/ci/engine/match/1545507.html?CMP=OTC-RSS</link>
          <description>Adelaide Strikers 135/6 * v Sydney Thunder 133/9</description>
        </item>
        <item>
          <title>Team Alpha 160/5 v Team Beta 88/2 *</title>
          <link>http://www.cricinfo.com/ci/engine/match/9999999.html?CMP=OTC-RSS</link>
          <description>Team Alpha 160/5 v Team Beta 88/2 *</description>
        </item>
      </channel></rss>
    `);
        assert.equal(parsedRss.length, 2);
        assert.equal(parsedRss[0].matchId, '1545507');
        assert.equal(parsedRss[0].isEnded, true);
        assert.equal(parsedRss[0].isLive, false);
        assert.match(parsedRss[0].rawText, /Match Ended/);
        assert.equal(parsedRss[1].matchId, '9999999');
        assert.equal(parsedRss[1].isLive, true);
        assert.equal(parsedRss[1].isEnded, false);
        assert.equal(parsedRss[1].battingTeam, 'Team Beta');
        const worldRes = await api(baseUrl, '/api/feeds/world');
        assert.equal(worldRes.status, 200);
        assert.ok(Array.isArray(worldRes.body.scores));
        const feedStatus = await api(baseUrl, '/api/feeds/status');
        assert.equal(feedStatus.status, 200);
        assert.ok(typeof feedStatus.body.indexedPlayers === 'number');
        const playersList = await api(baseUrl, '/api/players?q=');
        assert.equal(playersList.status, 200);
        assert.ok(Array.isArray(playersList.body.players));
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
    }
    finally {
        await ctx.shutdown();
    }
});
test('Always-live demo simulator emits balls automatically under 3s interval', async () => {
    const ctx = createApp({ dbPath: ':memory:', startDemo: true, seedDemo: true, demoIntervalMs: 500 });
    try {
        await new Promise((resolve) => {
            ctx.server.listen(0, '127.0.0.1', () => resolve());
        });
        const addr = ctx.server.address();
        assert(addr && typeof addr === 'object');
        const baseUrl = `http://127.0.0.1:${addr.port}`;
        const initial = await api(baseUrl, '/api/matches/demo');
        assert.equal(initial.status, 200);
        const seq0 = initial.body.match.lastSeq;
        assert.ok(seq0 >= 4);
        await new Promise((r) => setTimeout(r, 700));
        const after = await api(baseUrl, '/api/matches/demo/balls?since=' + seq0);
        assert.equal(after.status, 200);
        assert.ok(after.body.balls.length >= 1);
    }
    finally {
        await ctx.shutdown();
    }
});
test('Virtual Exchange (Back/Lay, Fast Ball auto-settlement, Cashout) & Fantasy XI work end to end', async () => {
    const { ctx, baseUrl } = await startTestServer();
    try {
        const fanSignup = await api(baseUrl, '/api/auth/signup', {
            method: 'POST',
            body: JSON.stringify({ email: 'exfan@example.com', password: 'password123', name: 'Ex Fan' }),
        });
        const fanToken = fanSignup.body.token;
        const adminLogin = await api(baseUrl, '/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'admin123' }),
        });
        const adminToken = adminLogin.body.token;
        const mRes = await api(baseUrl, '/api/exchange/demo/markets', {
            headers: { Authorization: `Bearer ${fanToken}` },
        });
        assert.equal(mRes.status, 200);
        assert.equal(mRes.body.walletBalance, 10000);
        assert.equal(mRes.body.markets.matchWinner.length, 2);
        // Place a Match Winner Back bet and Cash Out
        const teamA = mRes.body.markets.matchWinner[0];
        const mwBet = await api(baseUrl, '/api/exchange/demo/bets', {
            method: 'POST',
            headers: { Authorization: `Bearer ${fanToken}` },
            body: JSON.stringify({
                marketType: 'match_winner',
                side: 'back',
                stake: 1000,
                legs: [
                    {
                        marketType: 'match_winner',
                        side: 'back',
                        selectionLabel: `${teamA.team} Win (Back)`,
                        odds: teamA.backOdds,
                        condition: { kind: 'team_win', team: teamA.team },
                    },
                ],
            }),
        });
        assert.equal(mwBet.status, 201);
        assert.equal(mwBet.body.balance, 9000);
        assert.ok(mwBet.body.bet.cashoutQuote > 0);
        const co = await api(baseUrl, `/api/exchange/bets/${mwBet.body.bet.id}/cashout`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${fanToken}` },
        });
        assert.equal(co.status, 200);
        assert.equal(co.body.bet.status, 'cashed_out');
        assert.ok(co.body.balance > 9000);
        // Place Fast Next-Ball Boundary bet -> simulate 6 -> verify auto win settlement!
        const fastBet = await api(baseUrl, '/api/exchange/demo/bets', {
            method: 'POST',
            headers: { Authorization: `Bearer ${fanToken}` },
            body: JSON.stringify({
                marketType: 'fast_ball',
                side: 'back',
                stake: 200,
                legs: [
                    {
                        marketType: 'fast_ball',
                        side: 'back',
                        selectionLabel: 'Next Ball: Boundary (4/6)',
                        odds: 4.15,
                        condition: { kind: 'next_ball_boundary' },
                    },
                ],
            }),
        });
        assert.equal(fastBet.status, 201);
        await api(baseUrl, '/api/matches/demo/simulate', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: JSON.stringify({ runs: 6, shotZone: 'Long-On' }),
        });
        const afterMarkets = await api(baseUrl, '/api/exchange/demo/markets', {
            headers: { Authorization: `Bearer ${fanToken}` },
        });
        const settledFast = afterMarkets.body.bets.find((b) => b.id === fastBet.body.bet.id);
        assert.equal(settledFast.status, 'won');
        assert.equal(settledFast.payout, 830);
        // Fantasy XI: pick 11 players from pool, save team, verify live points & MVP leaderboard
        const fanRes = await api(baseUrl, '/api/fantasy/demo', {
            headers: { Authorization: `Bearer ${fanToken}` },
        });
        assert.equal(fanRes.status, 200);
        const pool = fanRes.body.pool;
        assert.ok(pool.length >= 11);
        const picked = pool.sort((a, b) => a.credits - b.credits).slice(0, 11).map((p) => p.name);
        const saveTeam = await api(baseUrl, '/api/fantasy/demo/team', {
            method: 'POST',
            headers: { Authorization: `Bearer ${fanToken}` },
            body: JSON.stringify({
                players: picked,
                captain: picked[0],
                viceCaptain: picked[1],
            }),
        });
        assert.equal(saveTeam.status, 201);
        assert.ok(saveTeam.body.team.totalPoints >= 0);
        assert.ok(saveTeam.body.leaderboard.length === 1);
    }
    finally {
        await ctx.shutdown();
    }
});
test('Match status truthfulness: completed cricsheet replay is read-only & stale/ended matches never report LIVE', async () => {
    const { ctx, baseUrl } = await startTestServer();
    try {
        // 1. Seed a completed cricsheet match with deliveries
        ctx.db
            .prepare(`INSERT INTO matches (
          id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
          cycle_number, target, event_name, match_date, outcome_text
        ) VALUES ('cricsheet-999001', 'Nepal vs Kuwait', 'Nepal', 'Kuwait', 'Kirtipur', 'ODI', 'cricsheet', 'completed', 2, 50, 1, 150, 'Test ODI', '2026-12-20', 'Nepal won by 210 runs')`)
            .run();
        const insertBall = ctx.db.prepare(`INSERT INTO balls (
        match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
        runs, extras, extras_type, wicket, batter, non_striker, bowler, commentary
      ) VALUES ('cricsheet-999001', ?, 1, 1, 1, ?, 1, 4, 0, NULL, 0, 'A. Batter', 'B. Partner', 'C. Bowler', 'Four through covers')`);
        for (let i = 1; i <= 5; i += 1) {
            insertBall.run(i, i);
        }
        // Starting replay on a completed cricsheet match must NOT mutate status or delete balls
        const started = ctx.engine.startRealMatchReplay('cricsheet-999001', 60_000);
        assert.equal(started, true);
        ctx.engine.stopRealMatchReplay('cricsheet-999001');
        const cricsheetAfter = await api(baseUrl, '/api/matches/cricsheet-999001');
        assert.equal(cricsheetAfter.status, 200);
        assert.equal(cricsheetAfter.body.match.status, 'completed');
        const ballCount = ctx.db
            .prepare("SELECT COUNT(*) as c FROM balls WHERE match_id = 'cricsheet-999001'")
            .get();
        assert.equal(ballCount.c, 5);
        // 2. Seed an active non-simulated match whose outcome_text says it already ended
        ctx.db
            .prepare(`INSERT INTO matches (
          id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
          cycle_number, target, event_name, match_date, outcome_text
        ) VALUES ('cricinfo-888001', 'India vs Australia', 'India', 'Australia', 'MCG', 'T20', 'cricinfo-rss', 'active', 2, 20, 1, 180, 'Bilateral T20I', '2026-12-20', 'India won by 24 runs')`)
            .run();
        // 3. Seed a stale empty 0/0 active cricapi-* stub with no score, no scorecard, no balls
        ctx.db
            .prepare(`INSERT INTO matches (
          id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
          cycle_number, target, event_name, match_date, outcome_text
        ) VALUES ('cricapi-stale-0001', 'Team X vs Team Y', 'Team X', 'Team Y', 'Venue', 'T20', 'official', 'active', 1, 20, 1, NULL, 'Domestic Cup', '2026-12-24', 'Team X opt to bat')`)
            .run();
        const repair = reconcileMatchStatuses(ctx.db);
        assert.equal(repair.flippedCompleted, 1);
        assert.equal(repair.removedStaleCricApi, 1);
        const listRes = await api(baseUrl, '/api/matches');
        assert.equal(listRes.status, 200);
        const ms = listRes.body.matches;
        const endedRow = ms.find((m) => m.id === 'cricinfo-888001');
        assert.ok(endedRow);
        assert.equal(endedRow.status, 'completed');
        const staleRow = ms.find((m) => m.id === 'cricapi-stale-0001');
        assert.equal(staleRow, undefined);
        const demoRow = ms.find((m) => m.id === 'demo');
        assert.ok(demoRow);
        assert.equal(demoRow.status, 'active');
        // 4. Verify CricAPI status & SQLite cache endpoint work cleanly without exposing secrets
        const cricStatus = await api(baseUrl, '/api/cricapi/status');
        assert.equal(cricStatus.status, 200);
        assert.ok(Array.isArray(cricStatus.body.endpoints));
        assert.ok(cricStatus.body.endpoints.includes('match_squad'));
        assert.ok(cricStatus.body.endpoints.includes('match_info'));
        assert.ok(cricStatus.body.endpoints.includes('match_points'));
        assert.ok(cricStatus.body.endpoints.includes('match_bbb'));
        assert.ok(cricStatus.body.endpoints.includes('players_info'));
        // Seed cached match_squad entry and verify API serves it directly from SQLite cache
        ctx.db
            .prepare(`INSERT INTO cricapi_cache (cache_key, endpoint, payload_json, fetched_at)
         VALUES ('match_squad?id=test-squad-1', 'match_squad', ?, ?)`)
            .run(JSON.stringify([
            { teamName: 'India', shortname: 'IND', players: [{ name: 'R. Sharma', role: 'Batter' }] },
            { teamName: 'Sri Lanka', shortname: 'SL', players: [{ name: 'C. Asalanka', role: 'Allrounder' }] },
        ]), Date.now());
        const squadRes = await api(baseUrl, '/api/cricapi/matches/cricapi-test-squad-1/squad');
        assert.equal(squadRes.status, 200);
        assert.equal(squadRes.body.cached, true);
        assert.equal(squadRes.body.data.length, 2);
        // 5. Verify pruneDemoHistory removes old demo cycles while preserving monotonic seq
        ctx.db.prepare("UPDATE matches SET cycle_number = 5 WHERE id = 'demo'").run();
        const insertDemoOld = ctx.db.prepare(`INSERT INTO balls (
        match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
        runs, extras, extras_type, wicket, batter, non_striker, bowler, commentary
      ) VALUES ('demo', ?, ?, 1, 1, 1, 1, 1, 0, NULL, 0, 'A', 'B', 'C', 'ok')`);
        insertDemoOld.run(100, 1);
        insertDemoOld.run(101, 2);
        insertDemoOld.run(102, 4);
        insertDemoOld.run(103, 5);
        const pruned = ctx.engine.pruneDemoHistory();
        assert.equal(pruned, 2);
        const remainSeqs = ctx.db.prepare("SELECT seq FROM balls WHERE match_id = 'demo' ORDER BY seq ASC").all().map((r) => r.seq);
        assert.deepEqual(remainSeqs, [102, 103]);
    }
    finally {
        await ctx.shutdown();
    }
});
