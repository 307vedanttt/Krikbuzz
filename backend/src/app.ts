import http from 'node:http';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase, type MatchFormat, type MatchStatus } from './db.js';
import {
  hashPassword,
  requireAdmin,
  requireAuth,
  signToken,
  verifyPassword,
  verifyToken,
  type AuthenticatedRequest,
  type AuthUser,
} from './auth.js';
import { askMatchQuestion, moderateChatMessage } from './ai.js';
import {
  importRecentCricsheetMatches,
  listWorldScores,
  syncCricApiIfConfigured,
  syncCricinfoRss,
} from './liveFeeds.js';
import { MatchEngine, type Bucket, type ExtrasType, type MatchEvent } from './matchEngine.js';
import { createWsHub, type WsHub } from './wsHub.js';

export interface AppContext {
  app: express.Express;
  server: http.Server;
  db: DatabaseSync;
  engine: MatchEngine;
  wsHub: WsHub;
  shutdown: () => Promise<void>;
}

export interface CreateAppOptions {
  dbPath?: string;
  startDemo?: boolean;
  startLiveFeeds?: boolean;
  demoIntervalMs?: number;
  redisUrl?: string;
}

const VALID_BUCKETS = new Set<Bucket>(['0-5', '6-10', '11+']);
const VALID_FORMATS = new Set<MatchFormat>(['BLITZ', 'T10', 'T20', 'ODI']);

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] : raw;
}

export function createApp(options: CreateAppOptions = {}): AppContext {
  const dbPath = options.dbPath ?? process.env.DB_PATH ?? './data/krikbuzz.db';
  const db = createDatabase(dbPath);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const sseListeners = new Map<string, Set<Response>>();

  let wsHub: WsHub;
  const engine = new MatchEngine(
    db,
    (event: MatchEvent) => {
      wsHub?.broadcast(event);
      const listeners = sseListeners.get(event.matchId);
      if (listeners) {
        const chunk = `data: ${JSON.stringify(event)}\n\n`;
        for (const res of listeners) {
          res.write(chunk);
        }
      }
    },
    (matchId: string) => wsHub?.getClientCount(matchId) ?? 0
  );

  wsHub = createWsHub(
    server,
    (matchId, since) => engine.getBallsSince(matchId, since),
    options.redisUrl ?? process.env.REDIS_URL
  );

  const chatRateBuckets = new Map<number, number[]>();

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/auth/signup', (req: Request, res: Response) => {
    const { email, password, name } = (req.body || {}) as {
      email?: string;
      password?: string;
      name?: string;
    };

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

    const user: AuthUser = {
      id: Number(result.lastInsertRowid),
      email: cleanEmail,
      name: cleanName,
      role: 'fan',
    };
    const token = signToken(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { email, password } = (req.body || {}) as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const row = db
      .prepare('SELECT id, email, name, password_hash, role FROM users WHERE email = ?')
      .get(cleanEmail) as
      | { id: number; email: string; name: string; password_hash: string; role: 'fan' | 'admin' }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const user: AuthUser = {
      id: Number(row.id),
      email: row.email,
      name: row.name,
      role: row.role,
    };
    const token = signToken(user);
    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  // Real-world cricket feeds (ESPNcricinfo live RSS + Cricsheet official JSON)
  app.get('/api/feeds/world', (_req: Request, res: Response) => {
    res.json({ scores: listWorldScores(db) });
  });

  app.post('/api/feeds/sync', async (_req: Request, res: Response) => {
    try {
      const scores = await syncCricinfoRss(db, (e) => wsHub?.broadcast(e));
      res.json({ scores });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  app.post('/api/feeds/import-cricsheet', async (_req: Request, res: Response) => {
    try {
      const importedIds = await importRecentCricsheetMatches(db, { forceDownload: true });
      const matches = engine.listMatches();
      wsHub?.broadcast({ type: 'match_update', matchId: 'world', importedIds });
      res.json({ importedIds, matches });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  // Matches list, creation, single match, and full broadcast scorecard
  app.get('/api/matches', (_req: Request, res: Response) => {
    res.json({ matches: engine.listMatches() });
  });

  app.post(
    '/api/matches',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const { id, title, teamA, teamB, venue, format, teamASquad, teamBSquad, startImmediately } =
        (req.body || {}) as {
          id?: string;
          title?: string;
          teamA?: string;
          teamB?: string;
          venue?: string;
          format?: MatchFormat;
          teamASquad?: string[];
          teamBSquad?: string[];
          startImmediately?: boolean;
        };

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
      } catch (err) {
        const status = (err as { status?: number }).status || 400;
        res.status(status).json({ error: (err as Error).message });
      }
    }
  );

  app.patch(
    '/api/matches/:id/status',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const { status } = (req.body || {}) as { status?: MatchStatus };
      if (!status || !['upcoming', 'active', 'completed'].includes(status)) {
        res.status(400).json({ error: 'status must be upcoming, active, or completed' });
        return;
      }
      try {
        const match = engine.updateMatchStatus(paramId(req), status);
        res.json({ match });
      } catch (err) {
        const code = (err as { status?: number }).status || 400;
        res.status(code).json({ error: (err as Error).message });
      }
    }
  );

  app.get('/api/matches/:id', (req: Request, res: Response) => {
    const summary = engine.getMatchSummary(paramId(req));
    if (!summary) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ match: summary });
  });

  app.get('/api/matches/:id/scorecard', (req: Request, res: Response) => {
    const scorecard = engine.getScorecard(paramId(req));
    if (!scorecard) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json(scorecard);
  });

  // Server-Sent Events stream for lightweight API subscribers
  app.get('/api/matches/:id/stream', (req: Request, res: Response) => {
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
        if (listeners.size === 0) sseListeners.delete(matchId);
      }
    });
  });

  // Balls catch-up endpoint
  app.get('/api/matches/:id/balls', (req: Request, res: Response) => {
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
  app.post(
    '/api/matches/:id/predictions',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const matchId = paramId(req);
      const { innings, over, bucket } = (req.body || {}) as {
        innings?: number;
        over?: number;
        bucket?: Bucket;
      };

      if (!bucket || !VALID_BUCKETS.has(bucket)) {
        res.status(400).json({ error: 'bucket must be one of "0-5", "6-10", "11+"' });
        return;
      }

      const match = engine.getMatchRow(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const targetInnings =
        innings !== undefined ? Number(innings) : Number(match.innings);
      const targetOver = Number(over);

      if (!Number.isInteger(targetInnings) || !Number.isInteger(targetOver)) {
        res.status(400).json({ error: 'innings and over must be integers' });
        return;
      }

      try {
        const prediction = engine.submitPrediction(
          req.user!.id,
          matchId,
          targetInnings,
          targetOver,
          bucket
        );
        res.status(201).json({ prediction });
      } catch (err) {
        const status = (err as { status?: number }).status || 400;
        res.status(status).json({ error: (err as Error).message });
      }
    }
  );

  app.get(
    '/api/matches/:id/predictions/me',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const predictions = engine.getUserPredictions(req.user!.id, paramId(req));
      res.json({ predictions });
    }
  );

  app.get('/api/matches/:id/leaderboard', (req: Request, res: Response) => {
    const matchId = paramId(req);
    if (!engine.getMatchRow(matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ leaderboard: engine.getLeaderboard(matchId) });
  });

  app.get('/api/matches/:id/chat', (req: Request, res: Response) => {
    const matchId = paramId(req);
    if (!engine.getMatchRow(matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const rows = db
      .prepare(
        `SELECT id, match_id as matchId, user_id as userId, user_name as userName, user_role as userRole, text, created_at as createdAt
         FROM chat_messages
         WHERE match_id = ?
         ORDER BY id DESC
         LIMIT 50`
      )
      .all(matchId)
      .reverse();
    res.json({ messages: rows });
  });

  app.post(
    '/api/matches/:id/chat',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const matchId = paramId(req);
      if (!engine.getMatchRow(matchId)) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const { text } = (req.body || {}) as { text?: string };
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'text is required' });
        return;
      }

      const now = Date.now();
      const windowStart = now - 10_000;
      const userId = req.user!.id;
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
        .prepare(
          'INSERT INTO chat_messages (match_id, user_id, user_name, user_role, text) VALUES (?, ?, ?, ?, ?)'
        )
        .run(matchId, userId, req.user!.name, req.user!.role, cleanText);

      const message = {
        id: Number(result.lastInsertRowid),
        matchId,
        userId,
        userName: req.user!.name,
        userRole: req.user!.role,
        text: cleanText,
        createdAt: new Date().toISOString(),
      };

      wsHub.broadcast({
        type: 'chat',
        matchId,
        message,
      });

      res.status(201).json({ message });
    }
  );

  app.post('/api/matches/:id/ask', async (req: Request, res: Response) => {
    const { question } = (req.body || {}) as { question?: string };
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
  const handleAdminScore = (req: AuthenticatedRequest, res: Response) => {
    const matchId = paramId(req);
    if (!engine.getMatchRow(matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const body = (req.body || {}) as {
      action?: 'step' | 'start' | 'stop';
      runs?: number;
      extrasType?: ExtrasType | null;
      wicket?: boolean;
      wicketType?: string | null;
      fielder?: string | null;
      shotZone?: string | null;
      batter?: string;
      nonStriker?: string;
      bowler?: string;
    };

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
    } catch (err) {
      const status = (err as { status?: number }).status || 400;
      res.status(status).json({ error: (err as Error).message });
    }
  };

  app.post('/api/matches/:id/replay', (req: Request, res: Response) => {
    const matchId = paramId(req);
    const { action } = (req.body || {}) as { action?: 'start' | 'stop' };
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

  app.locals.verifyToken = verifyToken;

  if (options.startDemo) {
    engine.startDemoLoop(options.demoIntervalMs);
  }

  let rssInterval: NodeJS.Timeout | null = null;
  if (options.startLiveFeeds) {
    void syncCricinfoRss(db, (e) => wsHub?.broadcast(e)).catch(() => {});
    void syncCricApiIfConfigured(db, (e) => wsHub?.broadcast(e)).catch(() => {});
    void importRecentCricsheetMatches(db).catch(() => {});
    rssInterval = setInterval(() => {
      void syncCricinfoRss(db, (e) => wsHub?.broadcast(e)).catch(() => {});
      void syncCricApiIfConfigured(db, (e) => wsHub?.broadcast(e)).catch(() => {});
    }, 10_000);
  }

  return {
    app,
    server,
    db,
    engine,
    wsHub,
    async shutdown() {
      if (rssInterval) clearInterval(rssInterval);
      engine.stopDemoLoop();
      for (const listeners of sseListeners.values()) {
        for (const res of listeners) res.end();
      }
      sseListeners.clear();
      await wsHub.close();
      await new Promise<void>((resolve) => {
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
