import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import AdmZip from 'adm-zip';
import { buildDeterministicCommentary } from './ai.js';
import type { BallDto, ExtrasType, MatchEvent } from './matchEngine.js';

const CRICINFO_RSS_URL = 'https://static.cricinfo.com/rss/livescores.xml';

const ENDED_OUTCOME_RE =
  /\b(won by|won the|match ended|match over|tied|no result|abandoned|drawn|complete)\b/i;

export function isEndedOutcomeText(text?: string | null): boolean {
  if (!text) return false;
  return ENDED_OUTCOME_RE.test(text);
}

/**
 * Enforce truthful match statuses across every non-simulated match in SQLite:
 * - Force historical `cricsheet` archive rows to `completed`.
 * - Force any `active` non-simulated match with a finished `outcome_text` to `completed`.
 * - Remove stale, unverified `cricapi-*` rows stuck in `active` with zero scores, no scorecard, and no balls.
 */
export function reconcileMatchStatuses(db: DatabaseSync): {
  flippedCompleted: number;
  removedStaleCricApi: number;
} {
  let flippedCompleted = 0;
  let removedStaleCricApi = 0;

  const cricsheetFix = db
    .prepare("UPDATE matches SET status = 'completed' WHERE source = 'cricsheet' AND status != 'completed'")
    .run();
  flippedCompleted += Number(cricsheetFix.changes || 0);

  const activeRows = db
    .prepare("SELECT id, outcome_text FROM matches WHERE source != 'simulated' AND status = 'active'")
    .all() as Array<{ id: string; outcome_text: string | null }>;

  for (const row of activeRows) {
    if (isEndedOutcomeText(row.outcome_text)) {
      db.prepare("UPDATE matches SET status = 'completed' WHERE id = ?").run(row.id);
      flippedCompleted += 1;
    }
  }

  const staleCricApiDel = db
    .prepare(
      `DELETE FROM matches
       WHERE id LIKE 'cricapi-%'
         AND status = 'active'
         AND live_score_a IS NULL
         AND live_score_b IS NULL
         AND external_scorecard_json IS NULL
         AND NOT EXISTS (SELECT 1 FROM balls WHERE balls.match_id = matches.id)`
    )
    .run();
  removedStaleCricApi += Number(staleCricApiDel.changes || 0);

  return { flippedCompleted, removedStaleCricApi };
}
const CRICSHEET_RECENT_ZIP_URL = 'https://cricsheet.org/downloads/recently_played_7_json.zip';

export interface LiveWorldScore {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  scoreA: string | null;
  scoreB: string | null;
  battingTeam: string | null;
  isLive: boolean;
  isEnded: boolean;
  link: string;
  rawText: string;
  updatedAt: string;
}

interface CricsheetDelivery {
  batter: string;
  bowler: string;
  non_striker: string;
  runs: { batter: number; extras: number; total: number };
  extras?: Record<string, number>;
  wickets?: Array<{
    player_out: string;
    kind: string;
    fielders?: Array<{ name?: string }>;
  }>;
}

interface CricsheetInnings {
  team: string;
  overs: Array<{ over: number; deliveries: CricsheetDelivery[] }>;
}

interface CricsheetMatch {
  info: {
    teams: [string, string];
    venue?: string;
    city?: string;
    dates?: string[];
    match_type?: string;
    overs?: number;
    event?: { name?: string; match_number?: number };
    players?: Record<string, string[]>;
    outcome?: {
      winner?: string;
      by?: { runs?: number; wickets?: number };
      result?: string;
    };
  };
  innings: CricsheetInnings[];
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function parseTeamAndScore(sideRaw: string): { team: string; score: string | null; batting: boolean } {
  const clean = sideRaw.trim();
  const batting = clean.includes('*');
  const withoutStar = clean.replace(/\*/g, '').trim();
  const m = withoutStar.match(/^(.*?)\s+(\d+\/\d+(?:\s*&\s*\d+\/\d+)?|\d+\s+ov.*)$/i);
  if (m) {
    return { team: m[1].trim(), score: m[2].trim(), batting };
  }
  return { team: withoutStar, score: null, batting };
}

export function parseCricinfoRssXml(xml: string): LiveWorldScore[] {
  const items: LiveWorldScore[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '';
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '';
    const descRaw = block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '';

    const title = decodeXmlEntities(titleRaw);
    const link = decodeXmlEntities(linkRaw);
    const rawText = decodeXmlEntities(descRaw) || title;
    if (!title || !link) continue;

    const idMatch = link.match(/\/match\/(\d+)\.html/i);
    const matchId = idMatch ? idMatch[1] : Buffer.from(link).toString('base64url').slice(0, 12);

    const sides = title.split(/\s+v\s+/i);
    const sideA = parseTeamAndScore(sides[0] || title);
    const sideB = parseTeamAndScore(sides[1] || '');
    const battingTeam = sideA.batting ? sideA.team : sideB.batting ? sideB.team : null;
    const parsedA = parseScoreString(sideA.score);
    const parsedB = parseScoreString(sideB.score);

    const hasResultKeyword = /\b(won by|won|tied|no result|abandoned|drawn)\b/i.test(
      `${title} ${rawText}`
    );
    const chaseWon = Boolean(
      parsedA &&
        parsedB &&
        ((battingTeam === sideB.team && parsedB.runs > parsedA.runs) ||
          (battingTeam === sideA.team && parsedA.runs > parsedB.runs))
    );
    const bothFinishedWithoutStar = Boolean(parsedA && parsedB && !battingTeam);
    const isEnded = hasResultKeyword || chaseWon || bothFinishedWithoutStar;
    const isLive = !isEnded && Boolean(sideA.score || sideB.score || battingTeam);

    let summaryText = rawText;
    if (isEnded && !hasResultKeyword && parsedA && parsedB) {
      if (parsedB.runs > parsedA.runs) {
        summaryText = `Match Ended — ${sideB.team} won (${sideB.score} vs ${sideA.score})`;
      } else if (parsedA.runs > parsedB.runs) {
        summaryText = `Match Ended — ${sideA.team} won (${sideA.score} vs ${sideB.score})`;
      } else {
        summaryText = `Match Ended — Tied (${sideA.score} vs ${sideB.score})`;
      }
    }

    items.push({
      matchId,
      title,
      teamA: sideA.team,
      teamB: sideB.team,
      scoreA: sideA.score,
      scoreB: sideB.score,
      battingTeam,
      isLive,
      isEnded,
      link,
      rawText: summaryText,
      updatedAt: new Date().toISOString(),
    });
  }

  return items;
}

export function listWorldScores(db: DatabaseSync): LiveWorldScore[] {
  const rows = db
    .prepare(
      'SELECT * FROM live_world_scores ORDER BY is_live DESC, updated_at DESC'
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    matchId: String(r.match_id),
    title: String(r.title),
    teamA: String(r.team_a),
    teamB: String(r.team_b),
    scoreA: r.score_a ? String(r.score_a) : null,
    scoreB: r.score_b ? String(r.score_b) : null,
    battingTeam: r.batting_team ? String(r.batting_team) : null,
    isLive: Boolean(r.is_live),
    isEnded: !Boolean(r.is_live) && Boolean(r.score_a || r.score_b),
    link: String(r.link),
    rawText: String(r.raw_text),
    updatedAt: String(r.updated_at),
  }));
}

export function parseScoreString(
  score: string | null
): { runs: number; wickets: number; overs: string | null } | null {
  if (!score) return null;
  const withOv = score.match(/(\d+)\s*\/\s*(\d+)\s*\(([^)]+)\)/);
  if (withOv) {
    const rawOv = withOv[3].trim();
    const overs = rawOv.includes('.') ? rawOv : `${rawOv}.0`;
    return { runs: Number(withOv[1]), wickets: Number(withOv[2]), overs };
  }
  const m = score.match(/(\d+)\s*\/\s*(\d+)/);
  if (m) return { runs: Number(m[1]), wickets: Number(m[2]), overs: null };
  const runsOnly = score.match(/^(\d+)$/);
  if (runsOnly) return { runs: Number(runsOnly[1]), wickets: 0, overs: null };
  return null;
}

export async function syncCricinfoRss(
  db: DatabaseSync,
  broadcast?: (event: MatchEvent) => void
): Promise<LiveWorldScore[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(CRICINFO_RSS_URL, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Cricinfo RSS returned HTTP ${res.status}`);
    }
    const xml = await res.text();
    const parsed = parseCricinfoRssXml(xml);
    if (parsed.length === 0) return listWorldScores(db);

    const prevMap = new Map<string, string>();
    for (const old of listWorldScores(db)) {
      prevMap.set(old.matchId, old.rawText);
    }

    const upsertWorld = db.prepare(
      `INSERT INTO live_world_scores (
        match_id, title, team_a, team_b, score_a, score_b, batting_team, is_live, link, raw_text, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(match_id) DO UPDATE SET
        title = excluded.title,
        team_a = excluded.team_a,
        team_b = excluded.team_b,
        score_a = excluded.score_a,
        score_b = excluded.score_b,
        batting_team = excluded.batting_team,
        is_live = excluded.is_live,
        link = excluded.link,
        raw_text = excluded.raw_text,
        updated_at = excluded.updated_at`
    );

    const deltaEvents: MatchEvent[] = [];
    let changed = false;

    db.exec('BEGIN;');
    try {
      for (const item of parsed) {
        if (prevMap.get(item.matchId) !== item.rawText) {
          changed = true;
        }
        upsertWorld.run(
          item.matchId,
          item.title,
          item.teamA,
          item.teamB,
          item.scoreA,
          item.scoreB,
          item.battingTeam,
          item.isLive ? 1 : 0,
          item.link,
          item.rawText,
          item.updatedAt
        );

        // Also mirror into matches table so live Cricinfo games open directly inside the Scoreboard
        const matchKey = `cricinfo-${item.matchId}`;
        const existingMatch = db
          .prepare(
            'SELECT id, live_score_a, live_score_b, live_batting_team FROM matches WHERE id = ?'
          )
          .get(matchKey) as
          | {
              id: string;
              live_score_a: string | null;
              live_score_b: string | null;
              live_batting_team: string | null;
            }
          | undefined;

        const isSecondInnings = Boolean(item.scoreA && item.scoreB);
        const innings = isSecondInnings ? 2 : 1;
        const parsedA = parseScoreString(item.scoreA);
        const parsedB = parseScoreString(item.scoreB);
        const target = isSecondInnings && parsedA ? parsedA.runs + 1 : null;
        const status = item.isEnded ? 'completed' : item.isLive ? 'active' : 'upcoming';
        const displayTitle =
          item.teamA && item.teamB ? `${item.teamA} vs ${item.teamB}` : item.title;

        if (!existingMatch) {
          db.prepare(
            `INSERT INTO matches (
              id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
              cycle_number, target, event_name, match_date, outcome_text, external_url,
              live_score_a, live_score_b, live_batting_team
            ) VALUES (?, ?, ?, ?, 'Live Broadcast Feed', 'T20', 'cricinfo-rss', ?, ?, 20, 1, ?, 'ESPNcricinfo Live RSS', ?, ?, ?, ?, ?, ?)`
          ).run(
            matchKey,
            displayTitle,
            item.teamA || 'Team A',
            item.teamB || 'Team B',
            status,
            innings,
            target,
            new Date().toISOString().slice(0, 10),
            item.rawText,
            item.link,
            item.scoreA,
            item.scoreB,
            item.battingTeam
          );

          if (item.isLive) {
            const comm = `LIVE RSS FEED: ${item.title}`;
            db.prepare(
              `INSERT INTO balls (
                match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
                runs, extras, extras_type, wicket, batter, non_striker, bowler, commentary
              ) VALUES (?, 1, 1, ?, 1, 1, 0, 0, 0, NULL, 0, ?, 'Live Feed', 'ESPNcricinfo RSS', ?)`
            ).run(matchKey, innings, item.battingTeam || item.teamA, comm);
          }
        } else {
          const scoreChanged =
            existingMatch.live_score_a !== item.scoreA ||
            existingMatch.live_score_b !== item.scoreB;

          db.prepare(
            `UPDATE matches
             SET title = ?, status = ?, innings = ?, target = ?, outcome_text = ?,
                 live_score_a = ?, live_score_b = ?, live_batting_team = ?, external_url = ?
             WHERE id = ?`
          ).run(
            displayTitle,
            status,
            innings,
            target,
            item.rawText,
            item.scoreA,
            item.scoreB,
            item.battingTeam,
            item.link,
            matchKey
          );

          if (scoreChanged && item.isLive) {
            const prevActive = parseScoreString(
              isSecondInnings ? existingMatch.live_score_b : existingMatch.live_score_a
            );
            const nextActive = isSecondInnings ? parsedB : parsedA;
            const deltaRuns = Math.max(0, (nextActive?.runs ?? 0) - (prevActive?.runs ?? 0));
            const deltaWkts = Math.max(
              0,
              (nextActive?.wickets ?? 0) - (prevActive?.wickets ?? 0)
            );
            const lastSeqRow = db
              .prepare('SELECT COALESCE(MAX(seq), 0) as maxSeq FROM balls WHERE match_id = ?')
              .get(matchKey) as { maxSeq: number };
            const nextSeq = Number(lastSeqRow.maxSeq) + 1;
            const comm = `LIVE RSS UPDATE: ${item.title}${
              deltaRuns > 0 || deltaWkts > 0
                ? ` (+${deltaRuns} runs${deltaWkts > 0 ? `, +${deltaWkts} wkt` : ''})`
                : ''
            }`;

            db.prepare(
              `INSERT INTO balls (
                match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
                runs, extras, extras_type, wicket, batter, non_striker, bowler, commentary
              ) VALUES (?, ?, 1, ?, 1, 1, 0, 0, 0, NULL, ?, ?, 'Live Feed', 'ESPNcricinfo RSS', ?)`
            ).run(
              matchKey,
              nextSeq,
              innings,
              deltaWkts > 0 ? 1 : 0,
              item.battingTeam || item.teamA,
              comm
            );

            deltaEvents.push({
              type: 'ball',
              matchId: matchKey,
              seq: nextSeq,
              cycleNumber: 1,
              innings,
              over: 1,
              ballInOver: 1,
              legalBall: true,
              runs: deltaRuns,
              extras: 0,
              extrasType: null,
              totalRuns: deltaRuns,
              wicket: deltaWkts > 0,
              wicketType: deltaWkts > 0 ? 'wicket' : null,
              fielder: null,
              dismissedBatter: null,
              shotZone: null,
              batter: item.battingTeam || item.teamA,
              nonStriker: 'Partner',
              bowler: 'Live Feed',
              commentary: comm,
              createdAt: item.updatedAt,
            });
          }
        }
      }
      // Mark previously active cricinfo matches that dropped off the live RSS feed as ended
      const activeIds = new Set(parsed.map((p) => `cricinfo-${p.matchId}`));
      const staleActive = db
        .prepare("SELECT id, title, outcome_text FROM matches WHERE source = 'cricinfo-rss' AND status = 'active'")
        .all() as Array<{ id: string; title: string; outcome_text: string | null }>;

      for (const oldMatch of staleActive) {
        if (!activeIds.has(oldMatch.id)) {
          const endedText = oldMatch.outcome_text?.startsWith('Match Ended')
            ? oldMatch.outcome_text
            : `Match Ended — ${oldMatch.outcome_text || oldMatch.title}`;
          db.prepare("UPDATE matches SET status = 'completed', outcome_text = ? WHERE id = ?").run(
            endedText,
            oldMatch.id
          );
          const rawWorldId = oldMatch.id.replace(/^cricinfo-/, '');
          db.prepare('UPDATE live_world_scores SET is_live = 0, raw_text = ? WHERE match_id = ?').run(
            endedText,
            rawWorldId
          );
          changed = true;
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    if (broadcast) {
      for (const evt of deltaEvents) broadcast(evt);
      if (changed) broadcast({ type: 'world_scores', matchId: 'world', scores: parsed });
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

let lastCricScoreSyncAt = 0;
let lastCricApiFeedState: {
  configured: boolean;
  status: string;
  reason: string | null;
  hitsToday: number | null;
  hitsLimit: number | null;
  lastSyncedAt: string | null;
} = {
  configured: Boolean((process.env.CRICAPI_KEY || '').trim()),
  status: 'idle',
  reason: null,
  hitsToday: null,
  hitsLimit: null,
  lastSyncedAt: null,
};

export function getCricApiFeedState() {
  return {
    ...lastCricApiFeedState,
    configured: Boolean((process.env.CRICAPI_KEY || '').trim()),
  };
}

const CRICAPI_MIN_POLL_MS = 20 * 60_000; // 20 min => ~72 hits/day (safe under 100/day free tier)
const CRICAPI_QUOTA_BACKOFF_MS = 60 * 60_000; // 1 hr backoff when daily limit is hit
let nextCricApiAllowedAt = 0;

export async function syncCricApiIfConfigured(
  db: DatabaseSync,
  broadcast?: (event: MatchEvent) => void,
  force = false
): Promise<number> {
  const apiKey = (process.env.CRICAPI_KEY || '').trim();
  if (!apiKey) {
    lastCricApiFeedState = { ...lastCricApiFeedState, configured: false, status: 'unconfigured' };
    return 0;
  }

  // Respect free-tier 100 hits/day limit and quota backoff
  if (!force && (Date.now() < nextCricApiAllowedAt || Date.now() - lastCricScoreSyncAt < CRICAPI_MIN_POLL_MS)) {
    return 0;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(
      `https://api.cricapi.com/v1/cricScore?apikey=${encodeURIComponent(apiKey)}`,
      { signal: controller.signal }
    );
    if (!res.ok) return 0;
    lastCricScoreSyncAt = Date.now();

    const payload = (await res.json()) as {
      status?: string;
      reason?: string;
      info?: { hitsToday?: number; hitsLimit?: number };
      data?: Array<{
        id: string;
        dateTimeGMT?: string;
        matchType?: string;
        status?: string;
        ms?: string;
        t1?: string;
        t2?: string;
        t1s?: string;
        t2s?: string;
        series?: string;
      }>;
    };
    lastCricApiFeedState = {
      configured: true,
      status: payload.status || 'unknown',
      reason: payload.reason || null,
      hitsToday: payload.info?.hitsToday ?? null,
      hitsLimit: payload.info?.hitsLimit ?? null,
      lastSyncedAt: new Date().toISOString(),
    };
    if (payload.status !== 'success' || !Array.isArray(payload.data)) {
      if ((payload.reason || '').toLowerCase().includes('exceeded')) {
        nextCricApiAllowedAt = Date.now() + CRICAPI_QUOTA_BACKOFF_MS;
      }
      reconcileMatchStatuses(db);
      return 0;
    }
    nextCricApiAllowedAt = 0;

    // Prioritize all live matches + top recent completed/upcoming limited-overs matches
    const liveItems = payload.data.filter((m) => m.ms === 'live');
    const resultItems = payload.data.filter((m) => m.ms === 'result').slice(0, 6);
    const fixtureItems = payload.data.filter((m) => m.ms === 'fixture').slice(0, 3);
    const selected = [...liveItems, ...resultItems, ...fixtureItems];

    let count = 0;
    const deltaEvents: MatchEvent[] = [];

    for (const m of selected) {
      if (!m.t1 || !m.t2) continue;
      const matchId = `cricapi-${m.id}`;
      const t1s = m.t1s?.trim() || null;
      const t2s = m.t2s?.trim() || null;
      const hasScores = Boolean(t1s || t2s);
      const isEndedStatus = isEndedOutcomeText(m.status);

      // Never store an empty unverified CricAPI match as LIVE
      if (m.ms === 'live' && !hasScores && !isEndedStatus) {
        continue;
      }

      const status = isEndedStatus || m.ms === 'result'
        ? 'completed'
        : m.ms === 'live'
        ? 'active'
        : 'upcoming';
      const hasBoth = Boolean(t1s && t2s);
      const t1Chasing = Boolean(
        hasBoth && m.status && m.status.toLowerCase().includes(m.t1.toLowerCase())
      );

      const inn1Team = t1Chasing ? m.t2 : m.t1;
      const inn2Team = t1Chasing ? m.t1 : m.t2;
      const inn1ScoreStr = t1Chasing ? t2s : t1s;
      const inn2ScoreStr = t1Chasing ? t1s : t2s;

      const parsed1 = parseScoreString(inn1ScoreStr);
      const parsed2 = parseScoreString(inn2ScoreStr);
      const innings = hasBoth ? 2 : 1;
      const target = hasBoth && parsed1 ? parsed1.runs + 1 : null;
      const activeTeam = hasBoth ? inn2Team : inn1ScoreStr ? inn1Team : m.t1;

      const prevRow = db
        .prepare('SELECT innings, live_score_a, live_score_b FROM matches WHERE id = ?')
        .get(matchId) as
        | { innings: number; live_score_a: string | null; live_score_b: string | null }
        | undefined;

      // Prevent stale CDN cache nodes from rolling scores backward
      if (prevRow && prevRow.innings === innings) {
        const prevActive = parseScoreString(hasBoth ? prevRow.live_score_b : prevRow.live_score_a);
        const nextActive = hasBoth ? parsed2 : parsed1;
        if (prevActive && nextActive && nextActive.runs < prevActive.runs) {
          continue;
        }
      }

      db.prepare(
        `INSERT INTO matches (
          id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
          cycle_number, target, event_name, match_date, outcome_text, external_url,
          live_score_a, live_score_b, live_batting_team
        ) VALUES (?, ?, ?, ?, 'Live Match Venue', ?, 'official', ?, ?, 20, 1, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          team_a = excluded.team_a,
          team_b = excluded.team_b,
          status = excluded.status,
          innings = excluded.innings,
          target = excluded.target,
          event_name = excluded.event_name,
          outcome_text = excluded.outcome_text,
          live_score_a = excluded.live_score_a,
          live_score_b = excluded.live_score_b,
          live_batting_team = excluded.live_batting_team`
      ).run(
        matchId,
        `${m.t1} vs ${m.t2}`,
        inn1Team,
        inn2Team,
        mapFormat(m.matchType),
        status,
        innings,
        target,
        m.series || 'CricketData Live API',
        (m.dateTimeGMT || new Date().toISOString()).slice(0, 10),
        m.status || null,
        `https://cricketdata.org/`,
        inn1ScoreStr,
        inn2ScoreStr,
        activeTeam
      );

      const scoreChanged =
        !prevRow ||
        prevRow.live_score_a !== inn1ScoreStr ||
        prevRow.live_score_b !== inn2ScoreStr;

      if (scoreChanged && status === 'active' && (parsed1 || parsed2)) {
        const prevActive = prevRow
          ? parseScoreString(hasBoth ? prevRow.live_score_b : prevRow.live_score_a)
          : null;
        const nextActive = hasBoth ? parsed2 : parsed1;
        const deltaRuns = prevActive
          ? Math.max(0, (nextActive?.runs ?? 0) - prevActive.runs)
          : nextActive?.runs ?? 0;
        const deltaWkts = prevActive
          ? Math.max(0, (nextActive?.wickets ?? 0) - prevActive.wickets)
          : 0;

        const lastSeqRow = db
          .prepare('SELECT COALESCE(MAX(seq), 0) as maxSeq FROM balls WHERE match_id = ?')
          .get(matchId) as { maxSeq: number };
        const nextSeq = Number(lastSeqRow.maxSeq) + 1;
        const comm = prevRow
          ? `CRICAPI LIVE UPDATE: ${activeTeam} ${hasBoth ? inn2ScoreStr : inn1ScoreStr} — ${
              m.status || 'Match live'
            }`
          : `CRICAPI LIVE CONNECTED: ${m.t1} ${t1s || ''} vs ${m.t2} ${t2s || ''} (${
              m.status || 'Live'
            })`;

        db.prepare(
          `INSERT INTO balls (
            match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
            runs, extras, extras_type, wicket, batter, non_striker, bowler, commentary
          ) VALUES (?, ?, 1, ?, 1, 1, 0, 0, 0, NULL, ?, ?, 'Live Feed', 'CricketData API', ?)`
        ).run(matchId, nextSeq, innings, deltaWkts > 0 ? 1 : 0, activeTeam, comm);

        deltaEvents.push({
          type: 'ball',
          matchId,
          seq: nextSeq,
          cycleNumber: 1,
          innings,
          over: 1,
          ballInOver: 1,
          legalBall: true,
          runs: deltaRuns,
          extras: 0,
          extrasType: null,
          totalRuns: deltaRuns,
          wicket: deltaWkts > 0,
          wicketType: deltaWkts > 0 ? 'wicket' : null,
          fielder: null,
          dismissedBatter: null,
          shotZone: null,
          batter: activeTeam,
          nonStriker: 'Partner',
          bowler: 'Live API',
          commentary: comm,
          createdAt: new Date().toISOString(),
        });
      }

      count += 1;
    }

    if (broadcast) {
      for (const evt of deltaEvents) broadcast(evt);
      if (count > 0) broadcast({ type: 'match_update', matchId: 'world', count });
    }
    return count;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

export interface CricApiScorecardPayload {
  inningsCards: Array<{
    innings: number;
    battingTeam: string;
    bowlingTeam: string;
    runs: number;
    wickets: number;
    overs: string;
    runRate: string;
    extras: { total: number; wides: number; noballs: number; byes: number; legbyes: number };
    batting: Array<{
      name: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      strikeRate: string;
      isOut: boolean;
      dismissal: string;
      isStriker: boolean;
    }>;
    bowling: Array<{
      name: string;
      overs: string;
      legalBalls: number;
      maidens: number;
      runs: number;
      wickets: number;
      economy: string;
    }>;
    fallOfWickets: Array<{
      wicketNumber: number;
      score: number;
      over: string;
      batter: string;
      dismissal: string;
    }>;
    currentPartnership: { runs: number; balls: number; batters: string[] } | null;
    overWorm: Array<{ over: number; runs: number; cumulativeRuns: number; wickets: number }>;
  }>;
}

export async function fetchCricApiScorecardIfNeeded(
  db: DatabaseSync,
  matchId: string,
  force = false
): Promise<CricApiScorecardPayload | null> {
  if (!matchId.startsWith('cricapi-')) return null;
  const apiKey = (process.env.CRICAPI_KEY || '').trim();
  if (!apiKey) return null;

  const row = db
    .prepare(
      'SELECT team_a, team_b, status, external_scorecard_json, external_scorecard_at FROM matches WHERE id = ?'
    )
    .get(matchId) as
    | {
        team_a: string;
        team_b: string;
        status: string;
        external_scorecard_json: string | null;
        external_scorecard_at: number | null;
      }
    | undefined;

  if (!row) return null;

  const ttlMs = row.status === 'completed' ? 3600_000 : 90_000;
  if (
    !force &&
    row.external_scorecard_json &&
    row.external_scorecard_at &&
    Date.now() - row.external_scorecard_at < ttlMs
  ) {
    try {
      return JSON.parse(row.external_scorecard_json) as CricApiScorecardPayload;
    } catch {
      // Refetch if cache corrupt
    }
  }

  if (Date.now() < nextCricApiAllowedAt) {
    if (row.external_scorecard_json) {
      try {
        return JSON.parse(row.external_scorecard_json) as CricApiScorecardPayload;
      } catch {
        return null;
      }
    }
    return null;
  }

  const cricId = matchId.slice('cricapi-'.length);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(
      `https://api.cricapi.com/v1/match_scorecard?apikey=${encodeURIComponent(
        apiKey
      )}&id=${encodeURIComponent(cricId)}`,
      { signal: controller.signal }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      status?: string;
      reason?: string;
      info?: { hitsToday?: number; hitsLimit?: number };
      data?: {
        venue?: string;
        status?: string;
        score?: Array<{ r: number; w: number; o: number; inning: string }>;
        scorecard?: Array<{
          inning?: string;
          batting?: Array<{
            batsman?: { name?: string };
            'dismissal-text'?: string;
            r?: number;
            b?: number;
            '4s'?: number;
            '6s'?: number;
            sr?: number;
          }>;
          bowling?: Array<{
            bowler?: { name?: string };
            o?: number;
            m?: number;
            r?: number;
            w?: number;
            eco?: number;
          }>;
          extras?: { r?: number; w?: number; nb?: number; b?: number; lb?: number };
        }>;
      };
    };

    if (json.info) {
      lastCricApiFeedState = {
        ...lastCricApiFeedState,
        configured: true,
        status: json.status || lastCricApiFeedState.status,
        reason: json.reason || null,
        hitsToday: json.info.hitsToday ?? lastCricApiFeedState.hitsToday,
        hitsLimit: json.info.hitsLimit ?? lastCricApiFeedState.hitsLimit,
        lastSyncedAt: new Date().toISOString(),
      };
    }
    if (json.status !== 'success' || !json.data) {
      if ((json.reason || '').toLowerCase().includes('exceeded')) {
        nextCricApiAllowedAt = Date.now() + CRICAPI_QUOTA_BACKOFF_MS;
      }
      if (row.external_scorecard_json) {
        try {
          return JSON.parse(row.external_scorecard_json) as CricApiScorecardPayload;
        } catch {
          return null;
        }
      }
      return null;
    }

    const cards = (json.data.scorecard || []).map((sc, idx) => {
      const scoreMeta = json.data?.score?.[idx];
      const battingTeam =
        (sc.inning || scoreMeta?.inning || (idx === 0 ? row.team_a : row.team_b))
          .replace(/\s+Inning\s+\d+/i, '')
          .trim();
      const bowlingTeam = battingTeam === row.team_a ? row.team_b : row.team_a;

      const batting = (sc.batting || []).map((b) => {
        const dismissal = b['dismissal-text'] || 'not out';
        const isOut = dismissal.toLowerCase() !== 'not out';
        return {
          name: b.batsman?.name || 'Batter',
          runs: Number(b.r ?? 0),
          balls: Number(b.b ?? 0),
          fours: Number(b['4s'] ?? 0),
          sixes: Number(b['6s'] ?? 0),
          strikeRate: Number(b.sr ?? 0).toFixed(1),
          isOut,
          dismissal,
          isStriker: !isOut,
        };
      });

      const bowling = (sc.bowling || []).map((bw) => {
        const oStr = String(bw.o ?? 0);
        const parts = oStr.split('.');
        const legalBalls = Number(parts[0] || 0) * 6 + Number(parts[1] || 0);
        return {
          name: bw.bowler?.name || 'Bowler',
          overs: oStr.includes('.') ? oStr : `${oStr}.0`,
          legalBalls,
          maidens: Number(bw.m ?? 0),
          runs: Number(bw.r ?? 0),
          wickets: Number(bw.w ?? 0),
          economy: Number(bw.eco ?? 0).toFixed(2),
        };
      });

      const runs =
        scoreMeta?.r ?? batting.reduce((s, b) => s + b.runs, 0) + Number(sc.extras?.r ?? 0);
      const wickets =
        scoreMeta?.w ?? batting.filter((b) => b.isOut).length;
      const ovRaw = String(scoreMeta?.o ?? 0);
      const overs = ovRaw.includes('.') ? ovRaw : `${ovRaw}.0`;
      const ovParts = overs.split('.');
      const totalLegal = Number(ovParts[0] || 0) * 6 + Number(ovParts[1] || 0);
      const runRate = totalLegal > 0 ? ((runs / totalLegal) * 6).toFixed(2) : '0.00';

      const notOutNames = batting.filter((b) => !b.isOut).map((b) => b.name);

      return {
        innings: idx + 1,
        battingTeam,
        bowlingTeam,
        runs,
        wickets,
        overs,
        runRate,
        extras: {
          total: Number(sc.extras?.r ?? 0),
          wides: Number(sc.extras?.w ?? 0),
          noballs: Number(sc.extras?.nb ?? 0),
          byes: Number(sc.extras?.b ?? 0),
          legbyes: Number(sc.extras?.lb ?? 0),
        },
        batting,
        bowling,
        fallOfWickets: [],
        currentPartnership:
          notOutNames.length > 0 ? { runs: 0, balls: 0, batters: notOutNames.slice(0, 2) } : null,
        overWorm: [],
      };
    });

    const resultPayload: CricApiScorecardPayload = { inningsCards: cards };

    // Update venue, latest live scores, active batters/bowler, and cache scorecard in SQLite
    const activeCard = cards[cards.length - 1];
    const notOuts = activeCard?.batting.filter((b) => !b.isOut).map((b) => b.name) || [];
    const lastBowler = activeCard?.bowling[activeCard.bowling.length - 1]?.name || null;
    const cardScoreA = cards[0] ? `${cards[0].runs}/${cards[0].wickets} (${cards[0].overs})` : null;
    const cardScoreB = cards[1] ? `${cards[1].runs}/${cards[1].wickets} (${cards[1].overs})` : null;

    db.prepare(
      `UPDATE matches
       SET venue = COALESCE(NULLIF(?, ''), venue),
           outcome_text = COALESCE(?, outcome_text),
           live_score_a = COALESCE(?, live_score_a),
           live_score_b = COALESCE(?, live_score_b),
           striker = COALESCE(?, striker),
           non_striker = COALESCE(?, non_striker),
           bowler = COALESCE(?, bowler),
           external_scorecard_json = ?,
           external_scorecard_at = ?
       WHERE id = ?`
    ).run(
      json.data.venue || '',
      json.data.status || null,
      cardScoreA,
      cardScoreB,
      notOuts[0] || null,
      notOuts[1] || null,
      lastBowler,
      JSON.stringify(resultPayload),
      Date.now(),
      matchId
    );

    return resultPayload;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function formatOutcome(outcome?: CricsheetMatch['info']['outcome']): string | null {
  if (!outcome) return null;
  if (outcome.winner && outcome.by?.runs) {
    return `${outcome.winner} won by ${outcome.by.runs} runs`;
  }
  if (outcome.winner && outcome.by?.wickets) {
    return `${outcome.winner} won by ${outcome.by.wickets} wickets`;
  }
  if (outcome.winner) return `${outcome.winner} won`;
  if (outcome.result) return outcome.result;
  return null;
}

function normalizeExtrasType(extras?: Record<string, number>): ExtrasType | null {
  if (!extras) return null;
  if (extras.wides) return 'wide';
  if (extras.noballs) return 'noball';
  if (extras.byes) return 'bye';
  if (extras.legbyes) return 'legbye';
  return null;
}

function mapFormat(matchType?: string, overs?: number): 'T20' | 'ODI' | 'T10' {
  const upper = (matchType || '').toUpperCase();
  if (upper.includes('ODI') || overs === 50) return 'ODI';
  if (overs === 10) return 'T10';
  return 'T20';
}

export async function importRecentCricsheetMatches(
  db: DatabaseSync,
  options: { cacheDir?: string; limit?: number; forceDownload?: boolean } = {}
): Promise<string[]> {
  const limit = options.limit ?? 60;
  const cacheDir = options.cacheDir || path.resolve('./data/cricsheet');
  fs.mkdirSync(cacheDir, { recursive: true });
  const zipCachePath = path.join(cacheDir, 'recently_played_7_json.zip');

  let zipBuffer: Buffer;
  const cacheFresh =
    !options.forceDownload &&
    fs.existsSync(zipCachePath) &&
    Date.now() - fs.statSync(zipCachePath).mtimeMs < 60 * 60 * 1000;

  if (cacheFresh) {
    zipBuffer = fs.readFileSync(zipCachePath);
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(CRICSHEET_RECENT_ZIP_URL, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Cricsheet returned HTTP ${res.status}`);
      }
      zipBuffer = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(zipCachePath, zipBuffer);
    } finally {
      clearTimeout(timer);
    }
  }

  const zip = new AdmZip(zipBuffer);
  const candidates: Array<{ fileId: string; date: string; data: CricsheetMatch }> = [];

  for (const entry of zip.getEntries()) {
    if (!entry.entryName.endsWith('.json')) continue;
    try {
      const data = JSON.parse(entry.getData().toString('utf8')) as CricsheetMatch;
      if (!data?.info?.teams || !Array.isArray(data.innings) || data.innings.length === 0) {
        continue;
      }
      const mType = (data.info.match_type || '').toUpperCase();
      if (!['T20', 'IT20', 'ODI', 'ODM'].includes(mType)) continue;
      const date = data.info.dates?.[0] || '2026-01-01';
      const fileId = path.basename(entry.entryName, '.json');
      candidates.push({ fileId, date, data });
    } catch {
      // Skip malformed entry
    }
  }

  candidates.sort((a, b) => b.date.localeCompare(a.date));
  const selected = candidates.slice(0, limit);
  const importedIds: string[] = [];

  for (const item of selected) {
    const matchId = `cricsheet-${item.fileId}`;
    const expectedDeliveries = item.data.innings
      .slice(0, 2)
      .reduce(
        (sum, inn) =>
          sum + (inn.overs || []).reduce((oSum, ov) => oSum + (ov.deliveries?.length || 0), 0),
        0
      );
    const existing = db
      .prepare('SELECT id, status FROM matches WHERE id = ?')
      .get(matchId) as { id: string; status: string } | undefined;
    if (existing) {
      const ballRow = db
        .prepare('SELECT COUNT(*) as c FROM balls WHERE match_id = ?')
        .get(matchId) as { c: number };
      if (ballRow.c >= expectedDeliveries && existing.status === 'completed') {
        importedIds.push(matchId);
        continue;
      }
      // Repair incomplete/corrupted cricsheet import so all deliveries across both innings & completed status are restored
      db.prepare('DELETE FROM balls WHERE match_id = ?').run(matchId);
      db.prepare('DELETE FROM innings_summaries WHERE match_id = ?').run(matchId);
      db.prepare('DELETE FROM matches WHERE id = ?').run(matchId);
    }

    const { data } = item;
    const innings1Team = data.innings[0]?.team || data.info.teams[0];
    const innings2Team =
      data.innings[1]?.team ||
      data.info.teams.find((t) => t !== innings1Team) ||
      data.info.teams[1];

    const format = mapFormat(data.info.match_type, data.info.overs);
    const maxOvers = data.info.overs || (format === 'ODI' ? 50 : 20);
    const venue = [data.info.venue, data.info.city].filter(Boolean).join(', ') || 'International Venue';
    const eventName = data.info.event?.name || `${data.info.match_type || format} Match`;
    const title = `${innings1Team} vs ${innings2Team}`;
    const outcomeText = formatOutcome(data.info.outcome);
    const squadA = data.info.players?.[innings1Team] || [];
    const squadB = data.info.players?.[innings2Team] || [];
    const externalUrl = `https://www.espncricinfo.com/ci/engine/match/${item.fileId}.html`;

    db.exec('BEGIN;');
    try {
      let inn1Runs = 0;
      const innCount = Math.min(2, data.innings.length);

      db.prepare(
        `INSERT INTO matches (
          id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
          cycle_number, target, event_name, match_date, outcome_text, external_url,
          team_a_squad_json, team_b_squad_json
        ) VALUES (?, ?, ?, ?, ?, ?, 'cricsheet', 'completed', ?, ?, 1, NULL, ?, ?, ?, ?, ?, ?)`
      ).run(
        matchId,
        title,
        innings1Team,
        innings2Team,
        venue,
        format,
        innCount,
        maxOvers,
        eventName,
        item.date,
        outcomeText,
        externalUrl,
        JSON.stringify(squadA),
        JSON.stringify(squadB)
      );

      const insertBall = db.prepare(
        `INSERT INTO balls (
          match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
          runs, extras, extras_type, wicket, wicket_type, fielder, dismissed_batter, shot_zone,
          batter, non_striker, bowler, commentary
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
      );

      let seq = 0;
      let lastBatter = squadA[0] || 'Batter';
      let lastNonStriker = squadA[1] || 'Non-Striker';
      let lastBowler = squadB[0] || 'Bowler';

      for (let innIdx = 0; innIdx < innCount; innIdx += 1) {
        const inn = data.innings[innIdx];
        const inningsNum = innIdx + 1;
        let innRuns = 0;
        let innWkts = 0;
        let innLegal = 0;
        const batterTotals = new Map<string, { runs: number; balls: number }>();
        const bowlerTotals = new Map<string, { wkts: number; runs: number }>();

        for (const overObj of inn.overs || []) {
          const overNum = overObj.over + 1;
          let legalInOver = 0;

          for (const del of overObj.deliveries || []) {
            seq += 1;
            const extrasType = normalizeExtrasType(del.extras);
            const legalBall = extrasType !== 'wide' && extrasType !== 'noball';
            if (legalBall) {
              legalInOver += 1;
              innLegal += 1;
            }
            const ballInOver = Math.max(1, legalInOver);

            const wkt = del.wickets && del.wickets.length > 0 ? del.wickets[0] : null;
            const fielder = wkt?.fielders?.[0]?.name || null;

            const ballDto: BallDto = {
              id: seq,
              matchId,
              seq,
              cycleNumber: 1,
              innings: inningsNum,
              over: overNum,
              ballInOver,
              legalBall,
              runs: del.runs.batter,
              extras: del.runs.extras,
              extrasType,
              totalRuns: del.runs.total,
              wicket: Boolean(wkt),
              wicketType: wkt?.kind || null,
              fielder,
              dismissedBatter: wkt?.player_out || null,
              shotZone: null,
              batter: del.batter,
              nonStriker: del.non_striker,
              bowler: del.bowler,
              commentary: '',
              createdAt: item.date,
            };

            const comm = buildDeterministicCommentary(ballDto);
            insertBall.run(
              matchId,
              seq,
              inningsNum,
              overNum,
              ballInOver,
              legalBall ? 1 : 0,
              del.runs.batter,
              del.runs.extras,
              extrasType,
              wkt ? 1 : 0,
              wkt?.kind || null,
              fielder,
              wkt?.player_out || null,
              del.batter,
              del.non_striker,
              del.bowler,
              comm
            );

            innRuns += del.runs.total;
            if (wkt) innWkts += 1;

            const bStat = batterTotals.get(del.batter) || { runs: 0, balls: 0 };
            bStat.runs += del.runs.batter;
            if (extrasType !== 'wide') bStat.balls += 1;
            batterTotals.set(del.batter, bStat);

            const bwStat = bowlerTotals.get(del.bowler) || { wkts: 0, runs: 0 };
            bwStat.runs += extrasType === 'bye' || extrasType === 'legbye' ? 0 : del.runs.total;
            if (wkt && wkt.kind !== 'run out') bwStat.wkts += 1;
            bowlerTotals.set(del.bowler, bwStat);

            lastBatter = del.batter;
            lastNonStriker = del.non_striker;
            lastBowler = del.bowler;
          }
        }

        if (inningsNum === 1) inn1Runs = innRuns;

        const topBat = Array.from(batterTotals.entries()).sort((a, b) => b[1].runs - a[1].runs)[0];
        const topBowl = Array.from(bowlerTotals.entries()).sort(
          (a, b) => b[1].wkts - a[1].wkts || a[1].runs - b[1].runs
        )[0];

        const oversStr = `${Math.floor(innLegal / 6)}.${innLegal % 6}`;
        const highlights = [
          `${inn.team} scored ${innRuns}/${innWkts} in ${oversStr} overs (${eventName}).`,
          topBat
            ? `Top batter: ${topBat[0]} with ${topBat[1].runs} runs off ${topBat[1].balls} balls.`
            : `${inn.team} innings completed.`,
          topBowl
            ? `Top bowler: ${topBowl[0]} took ${topBowl[1].wkts} wicket(s) for ${topBowl[1].runs} runs.`
            : `Total wickets fallen: ${innWkts}.`,
        ];

        db.prepare(
          'INSERT OR REPLACE INTO innings_summaries (match_id, cycle_number, innings, highlights_json) VALUES (?, 1, ?, ?)'
        ).run(matchId, inningsNum, JSON.stringify(highlights));
      }

      const target = innCount === 2 ? inn1Runs + 1 : null;
      db.prepare(
        'UPDATE matches SET target = ?, striker = ?, non_striker = ?, bowler = ? WHERE id = ?'
      ).run(target, lastBatter, lastNonStriker, lastBowler, matchId);

      db.exec('COMMIT;');
      importedIds.push(matchId);
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  return importedIds;
}

export interface CricApiFetchResult<T = unknown> {
  endpoint: string;
  status: 'ok' | 'cached' | 'quota_exceeded' | 'unconfigured' | 'unavailable';
  quotaExceeded: boolean;
  cached: boolean;
  stale: boolean;
  fetchedAt: number | null;
  reason: string | null;
  data: T | null;
}

export function getCricApiCacheStats(db: DatabaseSync) {
  const row = db
    .prepare('SELECT COUNT(*) as total FROM cricapi_cache')
    .get() as { total: number };
  const byEndpoint = db
    .prepare('SELECT endpoint, COUNT(*) as count FROM cricapi_cache GROUP BY endpoint')
    .all() as Array<{ endpoint: string; count: number }>;
  return {
    totalCachedEntries: Number(row?.total ?? 0),
    byEndpoint,
    backoffActive: Date.now() < nextCricApiAllowedAt,
    nextAllowedAt: nextCricApiAllowedAt > Date.now() ? new Date(nextCricApiAllowedAt).toISOString() : null,
  };
}

export async function fetchCricApiEndpoint<T = unknown>(
  db: DatabaseSync,
  endpoint: string,
  params: Record<string, string>,
  ttlMs: number,
  force = false
): Promise<CricApiFetchResult<T>> {
  const apiKey = (process.env.CRICAPI_KEY || '').trim();
  const sortedEntries = Object.entries(params).sort(([a], [b]) => a.localeCompare(b));
  const cacheKey = `${endpoint}?${sortedEntries.map(([k, v]) => `${k}=${v}`).join('&')}`;

  const cachedRow = db
    .prepare('SELECT payload_json, fetched_at FROM cricapi_cache WHERE cache_key = ?')
    .get(cacheKey) as { payload_json: string; fetched_at: number } | undefined;

  let cachedData: T | null = null;
  if (cachedRow) {
    try {
      cachedData = JSON.parse(cachedRow.payload_json) as T;
    } catch {
      cachedData = null;
    }
  }

  // Serve fresh cache without spending a CricAPI hit
  if (!force && cachedData !== null && cachedRow && Date.now() - cachedRow.fetched_at < ttlMs) {
    return {
      endpoint,
      status: 'cached',
      quotaExceeded: false,
      cached: true,
      stale: false,
      fetchedAt: cachedRow.fetched_at,
      reason: null,
      data: cachedData,
    };
  }

  if (!apiKey) {
    return {
      endpoint,
      status: cachedData !== null ? 'cached' : 'unconfigured',
      quotaExceeded: false,
      cached: cachedData !== null,
      stale: cachedData !== null,
      fetchedAt: cachedRow?.fetched_at ?? null,
      reason: 'CRICAPI_KEY not configured on server',
      data: cachedData,
    };
  }

  if (Date.now() < nextCricApiAllowedAt) {
    return {
      endpoint,
      status: 'quota_exceeded',
      quotaExceeded: true,
      cached: cachedData !== null,
      stale: cachedData !== null,
      fetchedAt: cachedRow?.fetched_at ?? null,
      reason: lastCricApiFeedState.reason || 'hits today exceeded hits limit',
      data: cachedData,
    };
  }

  const query = new URLSearchParams({ apikey: apiKey, ...params });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`https://api.cricapi.com/v1/${endpoint}?${query.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        endpoint,
        status: 'unavailable',
        quotaExceeded: false,
        cached: cachedData !== null,
        stale: cachedData !== null,
        fetchedAt: cachedRow?.fetched_at ?? null,
        reason: `HTTP ${res.status}`,
        data: cachedData,
      };
    }

    const payload = (await res.json()) as {
      status?: string;
      reason?: string;
      info?: { hitsToday?: number; hitsLimit?: number };
      data?: T;
    };

    lastCricApiFeedState = {
      configured: true,
      status: payload.status || 'unknown',
      reason: payload.reason || null,
      hitsToday: payload.info?.hitsToday ?? lastCricApiFeedState.hitsToday,
      hitsLimit: payload.info?.hitsLimit ?? lastCricApiFeedState.hitsLimit,
      lastSyncedAt: new Date().toISOString(),
    };

    if (payload.status !== 'success' || payload.data === undefined) {
      const exceeded = (payload.reason || '').toLowerCase().includes('exceeded');
      if (exceeded) {
        nextCricApiAllowedAt = Date.now() + CRICAPI_QUOTA_BACKOFF_MS;
      }
      return {
        endpoint,
        status: exceeded ? 'quota_exceeded' : 'unavailable',
        quotaExceeded: exceeded,
        cached: cachedData !== null,
        stale: cachedData !== null,
        fetchedAt: cachedRow?.fetched_at ?? null,
        reason: payload.reason || 'CricAPI returned non-success response',
        data: cachedData,
      };
    }

    nextCricApiAllowedAt = 0;
    const now = Date.now();
    db.prepare(
      `INSERT INTO cricapi_cache (cache_key, endpoint, payload_json, fetched_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         payload_json = excluded.payload_json,
         fetched_at = excluded.fetched_at`
    ).run(cacheKey, endpoint, JSON.stringify(payload.data), now);

    return {
      endpoint,
      status: 'ok',
      quotaExceeded: false,
      cached: false,
      stale: false,
      fetchedAt: now,
      reason: null,
      data: payload.data,
    };
  } catch (err) {
    return {
      endpoint,
      status: 'unavailable',
      quotaExceeded: false,
      cached: cachedData !== null,
      stale: cachedData !== null,
      fetchedAt: cachedRow?.fetched_at ?? null,
      reason: (err as Error).message,
      data: cachedData,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchCricApiMatchInfo(db: DatabaseSync, matchId: string, force = false) {
  const cricId = matchId.startsWith('cricapi-') ? matchId.slice('cricapi-'.length) : matchId;
  return fetchCricApiEndpoint<Record<string, unknown>>(
    db,
    'match_info',
    { id: cricId },
    6 * 3600_000,
    force
  );
}

export async function fetchCricApiMatchSquad(db: DatabaseSync, matchId: string, force = false) {
  const cricId = matchId.startsWith('cricapi-') ? matchId.slice('cricapi-'.length) : matchId;
  const result = await fetchCricApiEndpoint<
    Array<{
      teamName?: string;
      shortname?: string;
      players?: Array<{
        id?: string;
        name?: string;
        role?: string;
        battingStyle?: string;
        bowlingStyle?: string;
        country?: string;
        playerImg?: string;
      }>;
    }>
  >(db, 'match_squad', { id: cricId }, 12 * 3600_000, force);

  // Persist real announced squad names onto the match row if not already populated
  if (result.data && Array.isArray(result.data) && result.data.length >= 2) {
    const matchKey = matchId.startsWith('cricapi-') ? matchId : `cricapi-${cricId}`;
    const existing = db
      .prepare('SELECT team_a_squad_json, team_b_squad_json FROM matches WHERE id = ?')
      .get(matchKey) as { team_a_squad_json: string; team_b_squad_json: string } | undefined;
    if (existing) {
      const aEmpty = existing.team_a_squad_json === '[]' || !existing.team_a_squad_json;
      const bEmpty = existing.team_b_squad_json === '[]' || !existing.team_b_squad_json;
      if (aEmpty || bEmpty) {
        const namesA = (result.data[0]?.players || []).map((p) => p.name).filter(Boolean);
        const namesB = (result.data[1]?.players || []).map((p) => p.name).filter(Boolean);
        if (namesA.length || namesB.length) {
          db.prepare(
            'UPDATE matches SET team_a_squad_json = ?, team_b_squad_json = ? WHERE id = ?'
          ).run(JSON.stringify(namesA), JSON.stringify(namesB), matchKey);
        }
      }
    }
  }
  return result;
}

export async function fetchCricApiMatchPoints(db: DatabaseSync, matchId: string, force = false) {
  const cricId = matchId.startsWith('cricapi-') ? matchId.slice('cricapi-'.length) : matchId;
  return fetchCricApiEndpoint<Record<string, unknown>>(
    db,
    'match_points',
    { id: cricId, ruleset: '0' },
    30 * 60_000,
    force
  );
}

export async function fetchCricApiMatchBbb(db: DatabaseSync, matchId: string, force = false) {
  const cricId = matchId.startsWith('cricapi-') ? matchId.slice('cricapi-'.length) : matchId;
  return fetchCricApiEndpoint<Record<string, unknown>>(
    db,
    'match_bbb',
    { id: cricId },
    10 * 60_000,
    force
  );
}

export async function searchCricApiPlayers(db: DatabaseSync, search: string, force = false) {
  return fetchCricApiEndpoint<
    Array<{ id?: string; name?: string; country?: string }>
  >(db, 'players', { search: search.trim(), offset: '0' }, 24 * 3600_000, force);
}

export async function fetchCricApiPlayerInfo(db: DatabaseSync, playerId: string, force = false) {
  return fetchCricApiEndpoint<Record<string, unknown>>(
    db,
    'players_info',
    { id: playerId.trim() },
    24 * 3600_000,
    force
  );
}
