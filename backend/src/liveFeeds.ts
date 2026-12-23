import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import AdmZip from 'adm-zip';
import { buildDeterministicCommentary } from './ai.js';
import type { BallDto, ExtrasType, MatchEvent } from './matchEngine.js';

const CRICINFO_RSS_URL = 'https://static.cricinfo.com/rss/livescores.xml';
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
    const isLive = Boolean(sideA.score || sideB.score || battingTeam);

    items.push({
      matchId,
      title,
      teamA: sideA.team,
      teamB: sideB.team,
      scoreA: sideA.score,
      scoreB: sideB.score,
      battingTeam,
      isLive,
      link,
      rawText,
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
    link: String(r.link),
    rawText: String(r.raw_text),
    updatedAt: String(r.updated_at),
  }));
}

export function parseScoreString(score: string | null): { runs: number; wickets: number } | null {
  if (!score) return null;
  const m = score.match(/(\d+)\s*\/\s*(\d+)/);
  if (m) return { runs: Number(m[1]), wickets: Number(m[2]) };
  const runsOnly = score.match(/^(\d+)$/);
  if (runsOnly) return { runs: Number(runsOnly[1]), wickets: 0 };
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
        const status = item.isLive ? 'active' : 'upcoming';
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
            const activeScore = isSecondInnings ? parsedB : parsedA;
            const comm = `LIVE RSS CONNECTED: ${item.title}`;
            db.prepare(
              `INSERT INTO balls (
                match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
                runs, extras, extras_type, wicket, batter, non_striker, bowler, commentary
              ) VALUES (?, 1, 1, ?, 1, 1, 1, ?, 0, NULL, 0, ?, 'Partner', 'Live Feed', ?)`
            ).run(
              matchKey,
              innings,
              activeScore?.runs ?? 0,
              item.battingTeam || item.teamA,
              comm
            );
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
            const comm = `LIVE UPDATE: ${item.title}${
              deltaRuns > 0 || deltaWkts > 0
                ? ` (+${deltaRuns} runs${deltaWkts > 0 ? `, +${deltaWkts} wkt` : ''})`
                : ''
            }`;

            db.prepare(
              `INSERT INTO balls (
                match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
                runs, extras, extras_type, wicket, batter, non_striker, bowler, commentary
              ) VALUES (?, ?, 1, ?, 1, 1, 1, ?, 0, NULL, ?, ?, 'Partner', 'Live Feed', ?)`
            ).run(
              matchKey,
              nextSeq,
              innings,
              deltaRuns,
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

export async function syncCricApiIfConfigured(
  db: DatabaseSync,
  broadcast?: (event: MatchEvent) => void
): Promise<number> {
  const apiKey = (process.env.CRICAPI_KEY || '').trim();
  if (!apiKey) return 0;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(apiKey)}&offset=0`,
      { signal: controller.signal }
    );
    if (!res.ok) return 0;
    const payload = (await res.json()) as {
      status?: string;
      data?: Array<{
        id: string;
        name: string;
        matchType?: string;
        status?: string;
        venue?: string;
        date?: string;
        teams?: string[];
        score?: Array<{ r: number; w: number; o: number; inning: string }>;
        matchStarted?: boolean;
        matchEnded?: boolean;
      }>;
    };
    if (payload.status !== 'success' || !Array.isArray(payload.data)) return 0;

    let count = 0;
    for (const m of payload.data.slice(0, 8)) {
      if (!m.teams || m.teams.length < 2) continue;
      const matchId = `cricapi-${m.id}`;
      const score0 = m.score?.[0];
      const score1 = m.score?.[1];
      const sA = score0 ? `${score0.r}/${score0.w} (${score0.o})` : null;
      const sB = score1 ? `${score1.r}/${score1.w} (${score1.o})` : null;
      const status = m.matchEnded ? 'completed' : m.matchStarted ? 'active' : 'upcoming';
      const innings = score1 ? 2 : 1;
      const target = score1 && score0 ? score0.r + 1 : null;

      db.prepare(
        `INSERT INTO matches (
          id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
          cycle_number, target, event_name, match_date, outcome_text, live_score_a, live_score_b
        ) VALUES (?, ?, ?, ?, ?, ?, 'official', ?, ?, 20, 1, ?, 'CricAPI Live', ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          innings = excluded.innings,
          target = excluded.target,
          outcome_text = excluded.outcome_text,
          live_score_a = excluded.live_score_a,
          live_score_b = excluded.live_score_b`
      ).run(
        matchId,
        m.name,
        m.teams[0],
        m.teams[1],
        m.venue || 'Live Venue',
        mapFormat(m.matchType),
        status,
        innings,
        target,
        m.date || new Date().toISOString().slice(0, 10),
        m.status || null,
        sA,
        sB
      );
      count += 1;
    }

    if (count > 0 && broadcast) {
      broadcast({ type: 'match_update', matchId: 'world', count });
    }
    return count;
  } catch {
    return 0;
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
  const limit = options.limit ?? 6;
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
    const existing = db.prepare('SELECT id FROM matches WHERE id = ?').get(matchId);
    if (existing) {
      importedIds.push(matchId);
      continue;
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
