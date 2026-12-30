import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import express from 'express';
import cors from 'cors';
import { createDatabase } from './db.js';
import { hashPassword, requireAdmin, requireAuth, signToken, verifyPassword, verifyToken, } from './auth.js';
import { askMatchQuestion, moderateChatMessage } from './ai.js';
import { fetchCricApiMatchBbb, fetchCricApiMatchInfo, fetchCricApiMatchPoints, fetchCricApiMatchSquad, fetchCricApiPlayerInfo, fetchCricApiScorecardIfNeeded, getCricApiCacheStats, getCricApiFeedState, importRecentCricsheetMatches, listWorldScores, reconcileMatchStatuses, searchCricApiPlayers, syncCricApiIfConfigured, syncCricinfoRss, } from './liveFeeds.js';
import { MatchEngine } from './matchEngine.js';
import { PlayerStatsIndex } from './playerStats.js';
import { buildExchangeMarkets, cashoutExchangeBet, computeMatchPlayerMetrics, ensureWallet, getFantasyLeaderboard, listUserBets, placeExchangeBet, resetWallet, saveFantasyTeam, settleExchangeBetsForMatch, } from './exchangeFantasy.js';
import { createWsHub } from './wsHub.js';
const VALID_BUCKETS = new Set(['0-5', '6-10', '11+']);
const VALID_FORMATS = new Set(['BLITZ', 'T10', 'T20', 'ODI']);
function paramId(req) {
    const raw = req.params.id;
    return Array.isArray(raw) ? raw[0] : raw;
}
export function createApp(options = {}) {
    const dbPath = options.dbPath ?? process.env.DB_PATH ?? './data/krikbuzz.db';
    const db = createDatabase(dbPath, { seedDemo: options.seedDemo });
    reconcileMatchStatuses(db);
    // Immediately bound stale demo ball history on startup (keeps latest 2 cycles, monotonic seq preserved)
    const demoCycleRow = db
        .prepare("SELECT cycle_number FROM matches WHERE id = 'demo'")
        .get();
    if (demoCycleRow && Number(demoCycleRow.cycle_number) > 1) {
        const keepFrom = Math.max(1, Number(demoCycleRow.cycle_number) - 1);
        db.prepare("DELETE FROM balls WHERE match_id = 'demo' AND cycle_number < ?").run(keepFrom);
        db.prepare("DELETE FROM innings_summaries WHERE match_id = 'demo' AND cycle_number < ?").run(keepFrom);
    }
    const app = express();
    app.disable('x-powered-by');
    // Baseline HTTP security headers
    app.use((_req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
        next();
    });
    // Request ID, structured error logging, and bounded p95 latency metrics
    const metricsStartedAt = Date.now();
    const latencySamples = [];
    const MAX_LATENCY_SAMPLES = 500;
    let totalRequests = 0;
    let errorCount = 0;
    app.use((req, res, next) => {
        const requestId = req.headers['x-request-id'] || crypto.randomUUID();
        const startNs = process.hrtime.bigint();
        res.setHeader('x-request-id', String(requestId));
        res.on('finish', () => {
            const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
            totalRequests += 1;
            if (res.statusCode >= 500) {
                errorCount += 1;
            }
            latencySamples.push(durationMs);
            if (latencySamples.length > MAX_LATENCY_SAMPLES) {
                latencySamples.shift();
            }
            if (req.path !== '/api/health' && res.statusCode >= 400) {
                const entry = {
                    level: res.statusCode >= 500 ? 'error' : 'warn',
                    requestId: String(requestId),
                    method: req.method,
                    path: req.path,
                    status: res.statusCode,
                    durationMs: Number(durationMs.toFixed(2)),
                    timestamp: new Date().toISOString(),
                };
                console.error(JSON.stringify(entry));
            }
        });
        next();
    });
    // Sliding-window auth rate limiter (20 requests / 60s per IP)
    const authRateBuckets = new Map();
    function authRateLimit(req, res, next) {
        const ip = req.ip || req.socket.remoteAddress || 'unknown';
        const now = Date.now();
        const windowMs = 60_000;
        const maxAttempts = 20;
        const bucket = (authRateBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
        if (bucket.length >= maxAttempts) {
            res.setHeader('Retry-After', '60');
            res.status(429).json({ error: 'Too many auth requests. Please wait a minute and try again.' });
            return;
        }
        bucket.push(now);
        authRateBuckets.set(ip, bucket);
        next();
    }
    app.use(cors());
    app.use(express.json({ limit: '1mb' }));
    const server = http.createServer(app);
    const sseListeners = new Map();
    let wsHub;
    const engine = new MatchEngine(db, (event) => {
        wsHub?.broadcast(event);
        const listeners = sseListeners.get(event.matchId);
        if (listeners) {
            const chunk = `data: ${JSON.stringify(event)}\n\n`;
            for (const res of listeners) {
                res.write(chunk);
            }
        }
    }, (matchId) => wsHub?.getClientCount(matchId) ?? 0, (matchId, ball) => {
        try {
            const settled = settleExchangeBetsForMatch(db, engine, matchId, ball);
            if (settled > 0) {
                wsHub?.broadcast({ type: 'match_update', matchId });
            }
        }
        catch {
            // Keep ball loop resilient
        }
    });
    wsHub = createWsHub(server, (matchId, since) => engine.getBallsSince(matchId, since), options.redisUrl ?? process.env.REDIS_URL);
    const chatRateBuckets = new Map();
    const playerIndex = new PlayerStatsIndex();
    if (options.startLiveFeeds) {
        playerIndex.indexFromCricsheetZip();
    }
    app.get('/api/health', (_req, res) => {
        res.json({ status: 'ok' });
    });
    app.get('/api/metrics', (_req, res) => {
        const sorted = [...latencySamples].sort((a, b) => a - b);
        const count = sorted.length;
        const p50Ms = count > 0 ? sorted[Math.floor((count - 1) * 0.5)] : 0;
        const p95Ms = count > 0 ? sorted[Math.floor((count - 1) * 0.95)] : 0;
        const avgMs = count > 0 ? sorted.reduce((sum, v) => sum + v, 0) / count : 0;
        res.json({
            uptimeSec: Math.round((Date.now() - metricsStartedAt) / 1000),
            totalRequests,
            errorCount,
            p50Ms: Number(p50Ms.toFixed(2)),
            p95Ms: Number(p95Ms.toFixed(2)),
            avgMs: Number(avgMs.toFixed(2)),
            sampleSize: count,
            wsClients: wsHub?.getClientCount() ?? 0,
        });
    });
    // Studio neural TTS endpoint (OpenAI TTS if key configured, else Microsoft Neural edge-tts MP3)
    const ttsCache = new Map();
    const ttsInFlight = new Map();
    let activeTtsProcs = 0;
    const ttsWaitQueue = [];
    function acquireTtsSlot() {
        if (activeTtsProcs < 2) {
            activeTtsProcs += 1;
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            ttsWaitQueue.push(() => {
                activeTtsProcs += 1;
                resolve();
            });
        });
    }
    function releaseTtsSlot() {
        activeTtsProcs = Math.max(0, activeTtsProcs - 1);
        const next = ttsWaitQueue.shift();
        if (next)
            next();
    }
    const ALLOWED_TTS_VOICES = new Set([
        'en-US-GuyNeural',
        'en-IN-PrabhatNeural',
        'en-US-RogerNeural',
        'en-IN-NeerjaExpressiveNeural',
        'en-GB-OliverNeural',
        'en-AU-NatashaNeural',
    ]);
    const ttsScriptCandidates = [
        path.resolve(import.meta.dirname || process.cwd(), '..', 'scripts', 'tts.py'),
        path.resolve(process.cwd(), 'scripts', 'tts.py'),
        path.resolve(process.cwd(), 'backend', 'scripts', 'tts.py'),
    ];
    const ttsScriptPath = ttsScriptCandidates.find((p) => fs.existsSync(p)) || ttsScriptCandidates[0];
    function runEdgeTtsOnce(cleanText, chosenVoice, rate, pitch, volume) {
        return new Promise((resolve) => {
            execFile('python', [ttsScriptPath, cleanText, chosenVoice, rate, pitch, volume], { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024, timeout: 14000 }, (err, stdout) => {
                if (err || !stdout || stdout.length === 0) {
                    resolve(null);
                    return;
                }
                resolve(stdout);
            });
        });
    }
    async function synthesizeNeuralMp3(text, voice, energy) {
        const cleanText = text.trim().slice(0, 600);
        if (!cleanText)
            return null;
        const chosenVoice = ALLOWED_TTS_VOICES.has(voice) ? voice : 'en-US-GuyNeural';
        // Natural human prosody: avoid heavy pitch/speed warping that sounds robotic
        const rate = energy === 'climax'
            ? '+9%'
            : energy === 'hype'
                ? '+6%'
                : energy === 'calm' || energy === 'analyst'
                    ? '+0%'
                    : '+2%';
        const pitch = energy === 'climax'
            ? '+3Hz'
            : energy === 'hype'
                ? '+1Hz'
                : '+0Hz';
        const volume = energy === 'climax' ? '+6%' : energy === 'hype' ? '+3%' : '+0%';
        const cacheKey = `${chosenVoice}|${rate}|${pitch}|${volume}|${cleanText}`;
        const cached = ttsCache.get(cacheKey);
        if (cached)
            return cached;
        const existingJob = ttsInFlight.get(cacheKey);
        if (existingJob)
            return existingJob;
        const job = (async () => {
            // Optional studio-grade human voice via ElevenLabs (free tier: 10k chars/mo)
            const elevenKey = (process.env.ELEVENLABS_API_KEY || '').trim();
            const ELEVENLABS_VOICE_IDS = new Set([
                'K24eC7JpUgk8zMtQYrpV',
                'rhrTtcf6LsELC9peEFwi',
            ]);
            if (elevenKey) {
                try {
                    const voiceId = ELEVENLABS_VOICE_IDS.has(voice)
                        ? voice
                        : (process.env.ELEVENLABS_VOICE_ID || 'K24eC7JpUgk8zMtQYrpV').trim();
                    const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'xi-api-key': elevenKey,
                            Accept: 'audio/mpeg',
                        },
                        body: JSON.stringify({
                            text: cleanText,
                            model_id: 'eleven_turbo_v2_5',
                            voice_settings: {
                                stability: energy === 'climax' ? 0.32 : energy === 'hype' ? 0.42 : 0.58,
                                similarity_boost: 0.78,
                                style: energy === 'climax' ? 0.72 : energy === 'hype' ? 0.5 : 0.25,
                            },
                        }),
                    });
                    if (resp.ok) {
                        const buf = Buffer.from(await resp.arrayBuffer());
                        ttsCache.set(cacheKey, buf);
                        return buf;
                    }
                }
                catch {
                    // Fall through to OpenAI / edge-tts
                }
            }
            const ttsKey = (process.env.TTS_API_KEY || process.env.OPENAI_API_KEY || '').trim();
            if (ttsKey) {
                try {
                    const baseUrl = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
                    const resp = await fetch(`${baseUrl}/audio/speech`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${ttsKey}`,
                        },
                        body: JSON.stringify({
                            model: 'tts-1',
                            voice: energy === 'analyst' ? 'echo' : 'onyx',
                            input: cleanText,
                            speed: energy === 'hype' ? 1.06 : 1.0,
                        }),
                    });
                    if (resp.ok) {
                        const buf = Buffer.from(await resp.arrayBuffer());
                        ttsCache.set(cacheKey, buf);
                        return buf;
                    }
                }
                catch {
                    // Fall through to edge-tts
                }
            }
            await acquireTtsSlot();
            try {
                let out = await runEdgeTtsOnce(cleanText, chosenVoice, rate, pitch, volume);
                if (!out) {
                    await new Promise((r) => setTimeout(r, 200));
                    out = await runEdgeTtsOnce(cleanText, chosenVoice, '+15%', '+0Hz', '+0%');
                }
                if (out) {
                    if (ttsCache.size >= 300) {
                        const firstKey = ttsCache.keys().next().value;
                        if (firstKey)
                            ttsCache.delete(firstKey);
                    }
                    ttsCache.set(cacheKey, out);
                }
                return out;
            }
            finally {
                releaseTtsSlot();
            }
        })();
        ttsInFlight.set(cacheKey, job);
        try {
            return await job;
        }
        finally {
            ttsInFlight.delete(cacheKey);
        }
    }
    app.get('/api/tts', async (req, res) => {
        const text = typeof req.query.text === 'string' ? req.query.text : '';
        const voice = typeof req.query.voice === 'string' ? req.query.voice : 'en-US-GuyNeural';
        const energy = typeof req.query.energy === 'string' ? req.query.energy : 'normal';
        if (!text.trim()) {
            res.status(400).json({ error: 'text query parameter is required' });
            return;
        }
        const buf = await synthesizeNeuralMp3(text, voice, energy);
        if (!buf) {
            res.status(503).json({ error: 'Neural TTS audio unavailable right now' });
            return;
        }
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(buf);
    });
    app.post('/api/tts', async (req, res) => {
        const { text, voice, energy } = (req.body || {});
        if (!text?.trim()) {
            res.status(400).json({ error: 'text is required' });
            return;
        }
        const buf = await synthesizeNeuralMp3(text, voice || 'en-GB-OliverNeural', energy || 'normal');
        if (!buf) {
            res.status(503).json({ error: 'Neural TTS audio unavailable right now' });
            return;
        }
        res.setHeader('Content-Type', 'audio/mpeg');
        res.send(buf);
    });
    app.get('/api/feeds/status', (_req, res) => {
        res.json({
            cricApi: getCricApiFeedState(),
            cricinfoRssCount: listWorldScores(db).length,
            indexedPlayers: playerIndex.getPlayerCount(),
        });
    });
    app.get('/api/players/leaders', (_req, res) => {
        res.json(playerIndex.getStatLeaders(8));
    });
    app.get('/api/players', (req, res) => {
        const q = typeof req.query.q === 'string' ? req.query.q : '';
        const players = playerIndex.searchPlayers(q, 24);
        res.json({ players, totalIndexed: playerIndex.getPlayerCount() });
    });
    app.get('/api/players/:name', async (req, res) => {
        const rawName = Array.isArray(req.params.name) ? req.params.name[0] : req.params.name;
        const name = decodeURIComponent(rawName || '').trim();
        const profile = await playerIndex.getPlayerProfile(db, name);
        if (!profile) {
            res.status(404).json({
                error: `No recorded match history or career profile found for "${name}".`,
            });
            return;
        }
        res.json({ player: profile });
    });
    app.post('/api/auth/signup', authRateLimit, (req, res) => {
        const { email, password, name } = (req.body || {});
        if (!email || !password || !name) {
            res.status(400).json({ error: 'email, password, and name are required' });
            return;
        }
        const cleanEmail = email.trim().toLowerCase();
        const cleanName = name.trim();
        if (!cleanEmail.includes('@') || password.length < 4 || !cleanName) {
            res.status(400).json({ error: 'Valid email, name, and password (min 4 chars) required' });
            return;
        }
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
        if (existing) {
            res.status(409).json({ error: 'An account with this email already exists' });
            return;
        }
        const passwordHash = hashPassword(password);
        const result = db
            .prepare("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'fan')")
            .run(cleanEmail, cleanName, passwordHash);
        const user = {
            id: Number(result.lastInsertRowid),
            email: cleanEmail,
            name: cleanName,
            role: 'fan',
        };
        const token = signToken(user);
        res.status(201).json({ token, user });
    });
    app.post('/api/auth/login', authRateLimit, (req, res) => {
        const { email, password } = (req.body || {});
        if (!email || !password) {
            res.status(400).json({ error: 'email and password are required' });
            return;
        }
        const cleanEmail = email.trim().toLowerCase();
        const row = db
            .prepare('SELECT id, email, name, password_hash, role FROM users WHERE email = ?')
            .get(cleanEmail);
        if (!row || !verifyPassword(password, row.password_hash)) {
            res.status(401).json({ error: 'Invalid email or password' });
            return;
        }
        const user = {
            id: Number(row.id),
            email: row.email,
            name: row.name,
            role: row.role,
        };
        const token = signToken(user);
        res.json({ token, user });
    });
    app.get('/api/auth/me', requireAuth, (req, res) => {
        res.json({ user: req.user });
    });
    // Real-world cricket feeds (ESPNcricinfo live RSS + Cricsheet official JSON)
    app.get('/api/feeds/world', (_req, res) => {
        res.json({ scores: listWorldScores(db) });
    });
    app.post('/api/feeds/sync', async (_req, res) => {
        try {
            const [scores, cricApiCount] = await Promise.all([
                syncCricinfoRss(db, (e) => wsHub?.broadcast(e)),
                syncCricApiIfConfigured(db, (e) => wsHub?.broadcast(e), true),
            ]);
            res.json({ scores, cricApiCount });
        }
        catch (err) {
            res.status(502).json({ error: err.message });
        }
    });
    app.post('/api/feeds/import-cricsheet', async (_req, res) => {
        try {
            const importedIds = await importRecentCricsheetMatches(db, { forceDownload: true });
            playerIndex.indexFromCricsheetZip();
            const matches = engine.listMatches();
            wsHub?.broadcast({ type: 'match_update', matchId: 'world', importedIds });
            res.json({ importedIds, matches });
        }
        catch (err) {
            res.status(502).json({ error: err.message });
        }
    });
    // Cached, quota-safe CricketData.org (CricAPI v1) endpoints using server-side CRICAPI_KEY
    app.get('/api/cricapi/status', (_req, res) => {
        res.json({
            feed: getCricApiFeedState(),
            cache: getCricApiCacheStats(db),
            endpoints: [
                'cricScore',
                'match_scorecard',
                'match_info',
                'match_squad',
                'match_points',
                'match_bbb',
                'players',
                'players_info',
            ],
        });
    });
    app.get('/api/cricapi/matches/:id/info', async (req, res) => {
        const result = await fetchCricApiMatchInfo(db, paramId(req));
        res.json(result);
    });
    app.get('/api/cricapi/matches/:id/squad', async (req, res) => {
        const result = await fetchCricApiMatchSquad(db, paramId(req));
        res.json(result);
    });
    app.get('/api/cricapi/matches/:id/points', async (req, res) => {
        const result = await fetchCricApiMatchPoints(db, paramId(req));
        res.json(result);
    });
    app.get('/api/cricapi/matches/:id/bbb', async (req, res) => {
        const result = await fetchCricApiMatchBbb(db, paramId(req));
        res.json(result);
    });
    app.get('/api/cricapi/players', async (req, res) => {
        const search = String(req.query.search || '').trim();
        if (search.length < 2) {
            res.status(400).json({ error: 'Query parameter "search" must be at least 2 characters.' });
            return;
        }
        const result = await searchCricApiPlayers(db, search);
        res.json(result);
    });
    app.get('/api/cricapi/players/:playerId', async (req, res) => {
        const result = await fetchCricApiPlayerInfo(db, String(req.params.playerId || ''));
        res.json(result);
    });
    // Matches list, creation, single match, and full broadcast scorecard
    app.get('/api/matches', (_req, res) => {
        res.json({ matches: engine.listMatches() });
    });
    app.post('/api/matches', requireAuth, requireAdmin, (req, res) => {
        const { id, title, teamA, teamB, venue, format, teamASquad, teamBSquad, startImmediately } = (req.body || {});
        if (!teamA?.trim() || !teamB?.trim()) {
            res.status(400).json({ error: 'teamA and teamB are required' });
            return;
        }
        if (format && !VALID_FORMATS.has(format)) {
            res.status(400).json({ error: 'format must be BLITZ, T10, T20, or ODI' });
            return;
        }
        try {
            const match = engine.createMatch({
                id,
                title,
                teamA,
                teamB,
                venue,
                format,
                teamASquad,
                teamBSquad,
                startImmediately: startImmediately ?? true,
            });
            res.status(201).json({ match });
        }
        catch (err) {
            const status = err.status || 400;
            res.status(status).json({ error: err.message });
        }
    });
    app.patch('/api/matches/:id/status', requireAuth, requireAdmin, (req, res) => {
        const { status } = (req.body || {});
        if (!status || !['upcoming', 'active', 'completed'].includes(status)) {
            res.status(400).json({ error: 'status must be upcoming, active, or completed' });
            return;
        }
        try {
            const match = engine.updateMatchStatus(paramId(req), status);
            res.json({ match });
        }
        catch (err) {
            const code = err.status || 400;
            res.status(code).json({ error: err.message });
        }
    });
    app.get('/api/matches/:id', (req, res) => {
        const summary = engine.getMatchSummary(paramId(req));
        if (!summary) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        res.json({ match: summary });
    });
    app.get('/api/matches/:id/scorecard', async (req, res) => {
        const matchId = paramId(req);
        const external = await fetchCricApiScorecardIfNeeded(db, matchId);
        const scorecard = engine.getScorecard(matchId, external);
        if (!scorecard) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const balls = engine
            .getBallsSince(matchId, 0)
            .filter((b) => b.cycleNumber === scorecard.match.cycleNumber);
        const { mvpLeaderboard } = computeMatchPlayerMetrics(scorecard, balls, playerIndex);
        res.json({ ...scorecard, mvpLeaderboard });
    });
    // Server-Sent Events stream for lightweight API subscribers
    app.get('/api/matches/:id/stream', (req, res) => {
        const matchId = paramId(req);
        if (!engine.getMatchRow(matchId)) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders();
        const rawSince = Number(req.query.since ?? 0);
        const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;
        for (const ball of engine.getBallsSince(matchId, since)) {
            res.write(`data: ${JSON.stringify({ type: 'ball', ...ball })}\n\n`);
        }
        let set = sseListeners.get(matchId);
        if (!set) {
            set = new Set();
            sseListeners.set(matchId, set);
        }
        set.add(res);
        req.on('close', () => {
            const listeners = sseListeners.get(matchId);
            if (listeners) {
                listeners.delete(res);
                if (listeners.size === 0)
                    sseListeners.delete(matchId);
            }
        });
    });
    // Balls catch-up endpoint
    app.get('/api/matches/:id/balls', (req, res) => {
        const matchId = paramId(req);
        const match = engine.getMatchRow(matchId);
        if (!match) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const rawSince = Number(req.query.since ?? 0);
        const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;
        const balls = engine.getBallsSince(matchId, since);
        res.json({ balls });
    });
    // Predictions: submit + list user predictions
    app.post('/api/matches/:id/predictions', requireAuth, (req, res) => {
        const matchId = paramId(req);
        const { innings, over, bucket } = (req.body || {});
        if (!bucket || !VALID_BUCKETS.has(bucket)) {
            res.status(400).json({ error: 'bucket must be one of "0-5", "6-10", "11+"' });
            return;
        }
        const match = engine.getMatchRow(matchId);
        if (!match) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const targetInnings = innings !== undefined ? Number(innings) : Number(match.innings);
        const targetOver = Number(over);
        if (!Number.isInteger(targetInnings) || !Number.isInteger(targetOver)) {
            res.status(400).json({ error: 'innings and over must be integers' });
            return;
        }
        try {
            const prediction = engine.submitPrediction(req.user.id, matchId, targetInnings, targetOver, bucket);
            const stats = engine.getPredictionStats(matchId, targetInnings, targetOver);
            if (stats) {
                wsHub?.broadcast({ type: 'prediction_stats', ...stats });
            }
            res.status(201).json({ prediction, stats });
        }
        catch (err) {
            const status = err.status || 400;
            res.status(status).json({ error: err.message });
        }
    });
    app.get('/api/matches/:id/predictions/stats', (req, res) => {
        const matchId = paramId(req);
        const match = engine.getMatchRow(matchId);
        if (!match) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const innings = req.query.innings !== undefined ? Number(req.query.innings) : Number(match.innings);
        const over = req.query.over !== undefined ? Number(req.query.over) : 1;
        if (!Number.isInteger(innings) || !Number.isInteger(over)) {
            res.status(400).json({ error: 'innings and over must be integers' });
            return;
        }
        const stats = engine.getPredictionStats(matchId, innings, over);
        res.json(stats || { matchId, innings, over, total: 0, counts: { '0-5': 0, '6-10': 0, '11+': 0 } });
    });
    app.get('/api/matches/:id/predictions/me', requireAuth, (req, res) => {
        const predictions = engine.getUserPredictions(req.user.id, paramId(req));
        res.json({ predictions });
    });
    app.get('/api/matches/:id/leaderboard', (req, res) => {
        const matchId = paramId(req);
        if (!engine.getMatchRow(matchId)) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        res.json({ leaderboard: engine.getLeaderboard(matchId) });
    });
    app.get('/api/matches/:id/chat', (req, res) => {
        const matchId = paramId(req);
        if (!engine.getMatchRow(matchId)) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const rows = db
            .prepare(`SELECT id, match_id as matchId, user_id as userId, user_name as userName, user_role as userRole, text, created_at as createdAt
         FROM chat_messages
         WHERE match_id = ?
         ORDER BY id DESC
         LIMIT 50`)
            .all(matchId)
            .reverse();
        res.json({ messages: rows });
    });
    app.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
        const matchId = paramId(req);
        if (!engine.getMatchRow(matchId)) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const { text } = (req.body || {});
        if (typeof text !== 'string' || !text.trim()) {
            res.status(400).json({ error: 'text is required' });
            return;
        }
        const now = Date.now();
        const windowStart = now - 10_000;
        const userId = req.user.id;
        const recent = (chatRateBuckets.get(userId) || []).filter((ts) => ts > windowStart);
        if (recent.length >= 5) {
            const retryAfterMs = Math.max(200, recent[0] + 10_000 - now);
            res.status(429).json({
                error: 'Rate limit exceeded: max 5 chat messages per 10 seconds.',
                retryAfterMs,
            });
            return;
        }
        const mod = await moderateChatMessage(text);
        if (!mod.allowed) {
            res.status(422).json({
                error: mod.reason || 'Message flagged by AI moderation.',
            });
            return;
        }
        recent.push(now);
        chatRateBuckets.set(userId, recent);
        const cleanText = text.trim();
        const result = db
            .prepare('INSERT INTO chat_messages (match_id, user_id, user_name, user_role, text) VALUES (?, ?, ?, ?, ?)')
            .run(matchId, userId, req.user.name, req.user.role, cleanText);
        const message = {
            id: Number(result.lastInsertRowid),
            matchId,
            userId,
            userName: req.user.name,
            userRole: req.user.role,
            text: cleanText,
            createdAt: new Date().toISOString(),
        };
        wsHub.broadcast({
            type: 'chat',
            matchId,
            message,
        });
        res.status(201).json({ message });
    });
    app.post('/api/matches/:id/react', (req, res) => {
        const matchId = paramId(req);
        if (!engine.getMatchRow(matchId)) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const { reaction, userName } = (req.body || {});
        const allowed = new Set(['SIX!', 'WICKET!', 'CLUTCH!', 'THRILLER!']);
        const cleanReaction = reaction && allowed.has(reaction) ? reaction : 'CLUTCH!';
        const payload = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            matchId,
            reaction: cleanReaction,
            userName: (userName || 'Stadium Fan').slice(0, 32),
            createdAt: new Date().toISOString(),
        };
        wsHub.broadcast({ type: 'reaction', ...payload });
        res.status(201).json(payload);
    });
    app.post('/api/matches/:id/ask', async (req, res) => {
        const { question } = (req.body || {});
        if (typeof question !== 'string' || !question.trim()) {
            res.status(400).json({ error: 'question is required' });
            return;
        }
        const facts = engine.getFactContext(paramId(req));
        if (!facts) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const result = await askMatchQuestion(question, facts);
        res.json(result);
    });
    // Official Scorer Desk endpoint + Simulate alias (admin only)
    const handleAdminScore = (req, res) => {
        const matchId = paramId(req);
        if (!engine.getMatchRow(matchId)) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const body = (req.body || {});
        if (body.action === 'stop') {
            engine.stopDemoLoop();
            res.json({ status: 'stopped' });
            return;
        }
        if (body.action === 'start') {
            engine.startDemoLoop(options.demoIntervalMs);
            res.json({ status: 'running' });
            return;
        }
        try {
            const outcome = engine.recordBall(matchId, body);
            res.status(201).json({
                ball: outcome.ball,
                inningsEnded: outcome.inningsEnded,
                match: engine.getMatchSummary(matchId),
            });
        }
        catch (err) {
            const status = err.status || 400;
            res.status(status).json({ error: err.message });
        }
    };
    app.post('/api/matches/:id/replay', (req, res) => {
        const matchId = paramId(req);
        const { action } = (req.body || {});
        if (action === 'stop') {
            engine.stopRealMatchReplay(matchId);
            res.json({ replaying: false });
            return;
        }
        const ok = engine.startRealMatchReplay(matchId);
        if (!ok) {
            res.status(400).json({ error: 'Replay is available on imported Cricsheet matches.' });
            return;
        }
        res.json({ replaying: true });
    });
    app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, handleAdminScore);
    app.post('/api/matches/:id/score', requireAuth, requireAdmin, handleAdminScore);
    // Virtual Cricket Betting Exchange, Fast Markets, Cashout & Bet Builder
    function optionalAuthUser(req) {
        const h = req.headers.authorization;
        if (!h || !h.startsWith('Bearer '))
            return null;
        return verifyToken(h.slice('Bearer '.length).trim());
    }
    app.get('/api/exchange/:id/markets', (req, res) => {
        const matchId = paramId(req);
        const match = engine.getMatchSummary(matchId);
        if (!match) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const markets = buildExchangeMarkets(match);
        const user = optionalAuthUser(req);
        const walletBalance = user ? ensureWallet(db, user.id) : null;
        const bets = user ? listUserBets(db, engine, user.id, matchId) : [];
        res.json({ markets, walletBalance, bets });
    });
    app.post('/api/exchange/:id/bets', requireAuth, (req, res) => {
        const matchId = paramId(req);
        const { marketType, side, stake, legs } = (req.body || {});
        try {
            const result = placeExchangeBet(db, engine, req.user.id, matchId, {
                marketType: marketType || 'match_winner',
                side: side || 'back',
                stake: Number(stake || 0),
                legs: Array.isArray(legs) ? legs : [],
            });
            res.status(201).json(result);
        }
        catch (err) {
            const status = err.status || 400;
            res.status(status).json({ error: err.message });
        }
    });
    app.post('/api/exchange/bets/:betId/cashout', requireAuth, (req, res) => {
        const raw = Array.isArray(req.params.betId) ? req.params.betId[0] : req.params.betId;
        const betId = Number(raw);
        if (!Number.isInteger(betId) || betId <= 0) {
            res.status(400).json({ error: 'Invalid betId' });
            return;
        }
        try {
            const result = cashoutExchangeBet(db, engine, req.user.id, betId);
            res.json(result);
        }
        catch (err) {
            const status = err.status || 400;
            res.status(status).json({ error: err.message });
        }
    });
    app.post('/api/exchange/wallet/reset', requireAuth, (req, res) => {
        const balance = resetWallet(db, req.user.id);
        res.json({ balance });
    });
    // Dream11-Style Fantasy XI Builder & Match MVP Index
    app.get('/api/fantasy/:id', (req, res) => {
        const matchId = paramId(req);
        const scorecard = engine.getScorecard(matchId);
        if (!scorecard) {
            res.status(404).json({ error: 'Match not found' });
            return;
        }
        const balls = engine
            .getBallsSince(matchId, 0)
            .filter((b) => b.cycleNumber === scorecard.match.cycleNumber);
        const { pool, mvpLeaderboard } = computeMatchPlayerMetrics(scorecard, balls, playerIndex);
        const leaderboard = getFantasyLeaderboard(db, engine, playerIndex, matchId, scorecard, pool);
        const user = optionalAuthUser(req);
        const myTeam = user ? leaderboard.find((t) => t.userId === user.id) || null : null;
        res.json({
            match: scorecard.match,
            pool,
            mvpLeaderboard,
            myTeam,
            leaderboard,
        });
    });
    app.post('/api/fantasy/:id/team', requireAuth, (req, res) => {
        const matchId = paramId(req);
        const { players, captain, viceCaptain } = (req.body || {});
        try {
            const result = saveFantasyTeam(db, engine, playerIndex, { id: req.user.id, name: req.user.name }, matchId, {
                players: Array.isArray(players) ? players : [],
                captain: String(captain || ''),
                viceCaptain: String(viceCaptain || ''),
            });
            res.status(201).json(result);
        }
        catch (err) {
            const status = err.status || 400;
            res.status(status).json({ error: err.message });
        }
    });
    app.locals.verifyToken = verifyToken;
    if (options.startDemo) {
        engine.startDemoLoop(options.demoIntervalMs);
    }
    let rssInterval = null;
    if (options.startLiveFeeds) {
        void syncCricinfoRss(db, (e) => wsHub?.broadcast(e)).catch(() => { });
        void syncCricApiIfConfigured(db, (e) => wsHub?.broadcast(e), true).catch(() => { });
        void importRecentCricsheetMatches(db)
            .then(() => playerIndex.indexFromCricsheetZip())
            .catch(() => { });
        rssInterval = setInterval(() => {
            void syncCricinfoRss(db, (e) => wsHub?.broadcast(e)).catch(() => { });
            void syncCricApiIfConfigured(db, (e) => wsHub?.broadcast(e), false).catch(() => { });
        }, 30_000);
    }
    return {
        app,
        server,
        db,
        engine,
        wsHub,
        async shutdown() {
            if (rssInterval)
                clearInterval(rssInterval);
            engine.stopDemoLoop();
            for (const listeners of sseListeners.values()) {
                for (const res of listeners)
                    res.end();
            }
            sseListeners.clear();
            await wsHub.close();
            await new Promise((resolve) => {
                if (!server.listening) {
                    resolve();
                    return;
                }
                server.close(() => resolve());
            });
            db.close();
        },
    };
}
