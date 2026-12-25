import type { DatabaseSync } from 'node:sqlite';
import {
  buildDeterministicCommentary,
  generateBallCommentary,
  generateInningsSummary,
} from './ai.js';
import { DEFAULT_SQUADS, type MatchFormat, type MatchSource, type MatchStatus } from './db.js';
import {
  isEndedOutcomeText,
  parseScoreString,
  type CricApiScorecardPayload,
} from './liveFeeds.js';

export type Bucket = '0-5' | '6-10' | '11+';
export type ExtrasType = 'wide' | 'noball' | 'bye' | 'legbye';

export interface BallDto {
  id: number;
  matchId: string;
  seq: number;
  cycleNumber: number;
  innings: number;
  over: number;
  ballInOver: number;
  legalBall: boolean;
  runs: number;
  extras: number;
  extrasType: string | null;
  totalRuns: number;
  wicket: boolean;
  wicketType: string | null;
  fielder: string | null;
  dismissedBatter: string | null;
  shotZone: string | null;
  batter: string;
  nonStriker: string;
  bowler: string;
  commentary: string;
  createdAt: string;
}

export interface WinProbability {
  teamAProb: number;
  teamBProb: number;
  favorite: string;
  summary: string;
}

export interface MatchSummaryDto {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  venue: string;
  format: MatchFormat;
  source: MatchSource;
  status: MatchStatus;
  eventName: string | null;
  matchDate: string | null;
  outcomeText: string | null;
  externalUrl: string | null;
  innings: number;
  maxOvers: number;
  cycleNumber: number;
  target: number | null;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: string;
  requiredRunRate: string | null;
  projectedScore: number | null;
  lastSeq: number;
  currentOver: number;
  nextOpenOver: number;
  currentOverBalls: BallDto[];
  striker: string | null;
  nonStriker: string | null;
  bowler: string | null;
  teamASquad: string[];
  teamBSquad: string[];
  innings1Score: { runs: number; wickets: number; overs: string } | null;
  highlights: Array<{ innings: number; highlights: string[] }>;
  liveScoreA: string | null;
  liveScoreB: string | null;
  liveBattingTeam: string | null;
  replaying: boolean;
  winProbability: WinProbability;
  activeViewers: number;
}

export interface BattingRow {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
  isOut: boolean;
  dismissal: string;
  isStriker: boolean;
}

export interface BowlingRow {
  name: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: string;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  over: string;
  batter: string;
  dismissal: string;
}

export interface OverWormPoint {
  over: number;
  runs: number;
  cumulativeRuns: number;
  wickets: number;
}

export interface InningsScorecard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: string;
  extras: {
    total: number;
    wides: number;
    noballs: number;
    byes: number;
    legbyes: number;
  };
  batting: BattingRow[];
  bowling: BowlingRow[];
  fallOfWickets: FallOfWicket[];
  currentPartnership: { runs: number; balls: number; batters: string[] } | null;
  overWorm: OverWormPoint[];
}

export interface MatchScorecardDto {
  match: MatchSummaryDto;
  inningsCards: InningsScorecard[];
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
}

export interface BowlerStat {
  name: string;
  wickets: number;
  runsConceded: number;
  legalBalls: number;
  overs: string;
  economy: string;
}

export interface MatchFactContext {
  title: string;
  venue: string;
  format: string;
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: string;
  requiredRunRate: string | null;
  projectedScore: number | null;
  target: number | null;
  ballsRemaining: number;
  totalBallsRecorded: number;
  totalFours: number;
  totalSixes: number;
  topScorer: BatterStat | null;
  topBowler: BowlerStat | null;
  batters: BatterStat[];
  bowlers: BowlerStat[];
  currentPartnership: string | null;
  winProbability: WinProbability;
  lastBallSummary: string | null;
}

export interface LeaderboardEntry {
  userId: number;
  name: string;
  points: number;
  exactHits: number;
  predictionsCount: number;
}

export interface MatchEvent {
  type: 'ball' | 'commentary' | 'summary' | 'prediction_scored' | 'chat' | 'match_update' | 'world_scores' | 'reaction';
  matchId: string;
  seq?: number;
  [key: string]: unknown;
}

export interface SimulateBallInput {
  runs?: number;
  extrasType?: ExtrasType | null;
  wicket?: boolean;
  wicketType?: string | null;
  fielder?: string | null;
  shotZone?: string | null;
  batter?: string;
  nonStriker?: string;
  bowler?: string;
}

export interface CreateMatchInput {
  id?: string;
  title?: string;
  teamA: string;
  teamB: string;
  venue?: string;
  format?: MatchFormat;
  teamASquad?: string[];
  teamBSquad?: string[];
  startImmediately?: boolean;
}

const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
const FORMAT_OVERS: Record<MatchFormat, number> = {
  BLITZ: 5,
  T10: 10,
  T20: 20,
  ODI: 50,
};

function bucketForRuns(totalOverRuns: number): Bucket {
  if (totalOverRuns <= 5) return '0-5';
  if (totalOverRuns <= 10) return '6-10';
  return '11+';
}

function scoreBucket(predicted: Bucket, actual: Bucket): number {
  const diff = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completedOvers}.${rem}`;
}

function parseJsonArray(raw: unknown, fallback: string[]): string[] {
  if (typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed.map(String) : fallback;
  } catch {
    return fallback;
  }
}

function mapBallRow(row: Record<string, unknown>): BallDto {
  const runs = Number(row.runs);
  const extras = Number(row.extras);
  return {
    id: Number(row.id),
    matchId: String(row.match_id),
    seq: Number(row.seq),
    cycleNumber: Number(row.cycle_number),
    innings: Number(row.innings),
    over: Number(row.over_num),
    ballInOver: Number(row.ball_in_over),
    legalBall: Boolean(row.legal_ball),
    runs,
    extras,
    extrasType: row.extras_type ? String(row.extras_type) : null,
    totalRuns: runs + extras,
    wicket: Boolean(row.wicket),
    wicketType: row.wicket_type ? String(row.wicket_type) : null,
    fielder: row.fielder ? String(row.fielder) : null,
    dismissedBatter: row.dismissed_batter ? String(row.dismissed_batter) : null,
    shotZone: row.shot_zone ? String(row.shot_zone) : null,
    batter: String(row.batter),
    nonStriker: String(row.non_striker),
    bowler: String(row.bowler),
    commentary: row.commentary ? String(row.commentary) : '',
    createdAt: String(row.created_at),
  };
}

function formatDismissal(ball: BallDto): string {
  const kind = (ball.wicketType || 'caught').toLowerCase();
  if (kind === 'bowled') return `b ${ball.bowler}`;
  if (kind === 'lbw') return `lbw b ${ball.bowler}`;
  if (kind === 'caught behind') return `c wk b ${ball.bowler}`;
  if (kind === 'stumped') return `st ${ball.fielder || 'wk'} b ${ball.bowler}`;
  if (kind === 'run out') return `run out (${ball.fielder || 'sub'})`;
  return ball.fielder ? `c ${ball.fielder} b ${ball.bowler}` : `c & b ${ball.bowler}`;
}

export class MatchEngine {
  private demoTimer: NodeJS.Timeout | null = null;
  private demoPausedUntil = 0;
  private replayTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly db: DatabaseSync,
    private readonly broadcast: (event: MatchEvent) => void,
    private readonly getViewerCount: (matchId: string) => number = () => 0,
    private readonly onBallSettled: (matchId: string, ball: BallDto) => void = () => {}
  ) {}

  startDemoLoop(intervalMs = Number(process.env.DEMO_BALL_INTERVAL_MS || 2500)): void {
    if (this.demoTimer) return;
    const existingCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM balls WHERE match_id = ?').get('demo') as {
        c: number;
      }
    ).c;
    if (existingCount === 0) {
      for (let i = 0; i < 4; i += 1) {
        this.recordBall('demo');
      }
    }

    this.demoTimer = setInterval(() => {
      if (Date.now() < this.demoPausedUntil) return;
      try {
        const res = this.recordBall('demo');
        if (res.cycleCompleted) {
          this.demoPausedUntil = Date.now() + 4000;
        }
      } catch {
        // Keep demo loop resilient
      }
    }, Math.max(500, intervalMs));
  }

  stopDemoLoop(): void {
    if (this.demoTimer) {
      clearInterval(this.demoTimer);
      this.demoTimer = null;
    }
    for (const timer of this.replayTimers.values()) {
      clearInterval(timer);
    }
    this.replayTimers.clear();
  }

  startRealMatchReplay(matchId: string, intervalMs = 2200): boolean {
    if (this.replayTimers.has(matchId)) return true;
    const row = this.getMatchRow(matchId);
    if (!row || row.source !== 'cricsheet') return false;

    const allBalls = this.getBallsSince(matchId, 0);
    if (allBalls.length <= 4) return false;

    // Read-only replay stream: NEVER delete real deliveries or flip a completed match to 'active'!
    let cursor = 0;
    const timer = setInterval(() => {
      if (cursor >= allBalls.length) {
        this.stopRealMatchReplay(matchId);
        this.broadcast({ type: 'match_update', matchId });
        return;
      }
      const next = allBalls[cursor++];
      this.broadcast({ type: 'ball', ...next });

      const peekNext = allBalls[cursor];
      const overFinishedInReplay =
        !peekNext || peekNext.over !== next.over || peekNext.innings !== next.innings;
      if (overFinishedInReplay) {
        this.scoreOverPredictions(matchId, next.cycleNumber, next.innings, next.over);
      }
      this.onBallSettled(matchId, next);
    }, intervalMs);

    this.replayTimers.set(matchId, timer);
    this.broadcast({ type: 'match_update', matchId });
    return true;
  }

  stopRealMatchReplay(matchId: string): void {
    const t = this.replayTimers.get(matchId);
    if (t) {
      clearInterval(t);
      this.replayTimers.delete(matchId);
    }
  }

  getMatchRow(matchId: string): Record<string, unknown> | null {
    const row = this.db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId) as
      | Record<string, unknown>
      | undefined;
    return row || null;
  }

  createMatch(input: CreateMatchInput): MatchSummaryDto {
    const teamA = input.teamA.trim();
    const teamB = input.teamB.trim();
    const format: MatchFormat =
      input.format && input.format in FORMAT_OVERS ? input.format : 'T20';
    const maxOvers = FORMAT_OVERS[format];
    const title = (input.title || `${teamA} vs ${teamB}`).trim();
    const venue = (input.venue || 'International Cricket Stadium').trim();

    const rawId =
      input.id ||
      `${teamA}-${teamB}-${Date.now().toString(36)}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

    if (this.getMatchRow(rawId)) {
      throw Object.assign(new Error(`Match id "${rawId}" already exists`), { status: 409 });
    }

    const squadA =
      input.teamASquad && input.teamASquad.length >= 2
        ? input.teamASquad
        : Array.from({ length: 11 }, (_, idx) => `${teamA.slice(0, 3).toUpperCase()} Player ${idx + 1}`);
    const squadB =
      input.teamBSquad && input.teamBSquad.length >= 2
        ? input.teamBSquad
        : Array.from({ length: 11 }, (_, idx) => `${teamB.slice(0, 3).toUpperCase()} Player ${idx + 1}`);

    const status: MatchStatus = input.startImmediately ? 'active' : 'upcoming';

    this.db
      .prepare(
        `INSERT INTO matches (
          id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
          cycle_number, team_a_squad_json, team_b_squad_json, striker, non_striker, bowler
        ) VALUES (?, ?, ?, ?, ?, ?, 'official', ?, 1, ?, 1, ?, ?, ?, ?, ?)`
      )
      .run(
        rawId,
        title,
        teamA,
        teamB,
        venue,
        format,
        status,
        maxOvers,
        JSON.stringify(squadA),
        JSON.stringify(squadB),
        squadA[0],
        squadA[1],
        squadB[squadB.length - 1]
      );

    const summary = this.getMatchSummary(rawId)!;
    this.broadcast({ type: 'match_update', matchId: rawId, match: summary });
    return summary;
  }

  updateMatchStatus(matchId: string, status: MatchStatus): MatchSummaryDto {
    const row = this.getMatchRow(matchId);
    if (!row) {
      throw Object.assign(new Error('Match not found'), { status: 404 });
    }
    this.db.prepare('UPDATE matches SET status = ? WHERE id = ?').run(status, matchId);
    const summary = this.getMatchSummary(matchId)!;
    this.broadcast({ type: 'match_update', matchId, match: summary });
    return summary;
  }

  listMatches(): MatchSummaryDto[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM matches
         WHERE NOT (
           id LIKE 'cricapi-%'
           AND status = 'active'
           AND live_score_a IS NULL
           AND live_score_b IS NULL
           AND external_scorecard_json IS NULL
         )
         ORDER BY
           CASE
             WHEN status = 'active' AND (live_score_a IS NOT NULL OR source = 'official') THEN 0
             WHEN source = 'cricsheet' THEN 1
             WHEN id LIKE 'cricapi-%' AND status = 'completed' THEN 2
             WHEN status = 'completed' THEN 3
             WHEN status = 'upcoming' THEN 4
             ELSE 5
           END,
           COALESCE(match_date, created_at) DESC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.buildMatchSummary(r));
  }

  getMatchSummary(matchId: string): MatchSummaryDto | null {
    const row = this.getMatchRow(matchId);
    return row ? this.buildMatchSummary(row) : null;
  }

  getBallsSince(matchId: string, sinceSeq: number): BallDto[] {
    const rows = this.db
      .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC')
      .all(matchId, sinceSeq) as Array<Record<string, unknown>>;
    return rows.map(mapBallRow);
  }

  private getInningsBalls(matchId: string, cycleNumber: number, innings: number): BallDto[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM balls WHERE match_id = ? AND cycle_number = ? AND innings = ? ORDER BY seq ASC'
      )
      .all(matchId, cycleNumber, innings) as Array<Record<string, unknown>>;
    return rows.map(mapBallRow);
  }

  private computeWinProbability(
    teamA: string,
    teamB: string,
    innings: number,
    runs: number,
    wickets: number,
    legalBalls: number,
    maxOvers: number,
    target: number | null,
    status: MatchStatus = 'active',
    outcomeText: string | null = null
  ): WinProbability {
    if (status === 'upcoming') {
      return { teamAProb: 50, teamBProb: 50, favorite: teamA, summary: 'Match not started yet' };
    }

    if (status === 'completed' && outcomeText) {
      const lower = outcomeText.toLowerCase();
      if (lower.includes(teamB.toLowerCase()) && lower.includes('won')) {
        return { teamAProb: 0, teamBProb: 100, favorite: teamB, summary: outcomeText };
      }
      if (lower.includes(teamA.toLowerCase()) && lower.includes('won')) {
        return { teamAProb: 100, teamBProb: 0, favorite: teamA, summary: outcomeText };
      }
      return { teamAProb: 50, teamBProb: 50, favorite: teamA, summary: outcomeText };
    }

    const totalBalls = maxOvers * 6;
    if (innings === 1) {
      const crr = legalBalls > 0 ? (runs / legalBalls) * 6 : 7.5;
      const parRate = maxOvers === 50 ? 5.6 : 8.2;
      const rawA = Math.round(
        Math.max(15, Math.min(85, 50 + (crr - parRate) * 4 - wickets * 3))
      );
      return {
        teamAProb: rawA,
        teamBProb: 100 - rawA,
        favorite: rawA >= 50 ? teamA : teamB,
        summary: `Based on ${crr.toFixed(2)} CRR & ${10 - wickets} wickets in hand`,
      };
    }

    if (target === null) {
      return { teamAProb: 50, teamBProb: 50, favorite: teamA, summary: 'Chase underway' };
    }

    if (runs >= target) {
      return {
        teamAProb: 0,
        teamBProb: 100,
        favorite: teamB,
        summary: `${teamB} won by ${10 - wickets} wickets`,
      };
    }

    const ballsLeft = Math.max(0, totalBalls - legalBalls);
    if (wickets >= 10 || ballsLeft === 0) {
      return {
        teamAProb: 100,
        teamBProb: 0,
        favorite: teamA,
        summary: `${teamA} won by ${target - 1 - runs} runs`,
      };
    }

    const runsNeeded = target - runs;
    const rrr = (runsNeeded / ballsLeft) * 6;
    const crr = legalBalls > 0 ? (runs / legalBalls) * 6 : rrr;
    const wicketPenalty = wickets * 4.5;
    const rateEdge = (crr - rrr) * 5.5;
    const teamBProb = Math.round(Math.max(5, Math.min(95, 55 + rateEdge - wicketPenalty)));
    const teamAProb = 100 - teamBProb;
    return {
      teamAProb,
      teamBProb,
      favorite: teamBProb >= 50 ? teamB : teamA,
      summary: `Needs ${runsNeeded} off ${ballsLeft} balls (RRR ${rrr.toFixed(2)})`,
    };
  }

  private buildMatchSummary(row: Record<string, unknown>): MatchSummaryDto {
    const matchId = String(row.id);
    const teamA = String(row.team_a);
    const teamB = String(row.team_b);
    const innings = Number(row.innings);
    const cycleNumber = Number(row.cycle_number);
    const maxOvers = Number(row.max_overs);
    const target = row.target !== null && row.target !== undefined ? Number(row.target) : null;
    const status = String(row.status) as MatchStatus;
    const format = (String(row.format || 'T20') as MatchFormat) || 'T20';
    const source = (String(row.source || 'official') as MatchSource) || 'official';

    const teamASquad = parseJsonArray(row.team_a_squad_json, []);
    const teamBSquad = parseJsonArray(row.team_b_squad_json, []);

    const currentBalls = this.getInningsBalls(matchId, cycleNumber, innings);
    let runs = currentBalls.reduce((sum, b) => sum + b.totalRuns, 0);
    let wickets = currentBalls.filter((b) => b.wicket).length;
    let legalBalls = currentBalls.filter((b) => b.legalBall).length;

    const liveScoreA = row.live_score_a ? String(row.live_score_a) : null;
    const liveScoreB = row.live_score_b ? String(row.live_score_b) : null;
    const liveBattingTeam = row.live_batting_team ? String(row.live_batting_team) : null;
    let hasExplicitOvers = source !== 'cricinfo-rss' && !matchId.startsWith('cricapi-');

    if (source === 'cricinfo-rss' || matchId.startsWith('cricapi-')) {
      const parsedA = parseScoreString(liveScoreA);
      const parsedB = parseScoreString(liveScoreB);
      const activeParsed = innings === 2 && parsedB ? parsedB : parsedA;
      if (activeParsed) {
        runs = activeParsed.runs;
        wickets = activeParsed.wickets;
        if (activeParsed.overs) {
          const [ovWhole, ovPart] = activeParsed.overs.split('.');
          legalBalls = Number(ovWhole || 0) * 6 + Number(ovPart || 0);
          hasExplicitOvers = true;
        } else {
          legalBalls = 0;
          hasExplicitOvers = false;
        }
      }
    }

    const overs = hasExplicitOvers ? formatOvers(legalBalls) : 'Live';
    const runRate = hasExplicitOvers && legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : '—';

    const ballsRemaining = Math.max(0, maxOvers * 6 - legalBalls);
    const requiredRunRate =
      innings === 2 && target !== null && ballsRemaining > 0
        ? (((Math.max(0, target - runs)) / ballsRemaining) * 6).toFixed(2)
        : null;
    const projectedScore =
      innings === 1 && legalBalls > 0
        ? Math.round((runs / legalBalls) * (maxOvers * 6))
        : null;

    const lastSeqRow = this.db
      .prepare('SELECT COALESCE(MAX(seq), 0) as maxSeq FROM balls WHERE match_id = ?')
      .get(matchId) as { maxSeq: number };

    const currentOver = Math.min(maxOvers, Math.floor(legalBalls / 6) + 1);
    const overInProgress = legalBalls % 6 !== 0 || currentBalls.some((b) => b.over === currentOver);
    const nextOpenOver = overInProgress ? currentOver + 1 : currentOver;
    const currentOverBalls = currentBalls.filter((b) => b.over === currentOver);

    let innings1Score: { runs: number; wickets: number; overs: string } | null = null;
    if (innings === 2) {
      if ((source === 'cricinfo-rss' || matchId.startsWith('cricapi-')) && liveScoreA) {
        const parsedA = parseScoreString(liveScoreA);
        if (parsedA) {
          innings1Score = {
            runs: parsedA.runs,
            wickets: parsedA.wickets,
            overs: parsedA.overs || 'Inn 1',
          };
        }
      } else {
        const inn1Balls = this.getInningsBalls(matchId, cycleNumber, 1);
        const i1Runs = inn1Balls.reduce((s, b) => s + b.totalRuns, 0);
        const i1Wkts = inn1Balls.filter((b) => b.wicket).length;
        const i1Legal = inn1Balls.filter((b) => b.legalBall).length;
        innings1Score = { runs: i1Runs, wickets: i1Wkts, overs: formatOvers(i1Legal) };
      }
    }

    const summaryRows = this.db
      .prepare(
        'SELECT innings, highlights_json FROM innings_summaries WHERE match_id = ? AND cycle_number = ? ORDER BY innings ASC'
      )
      .all(matchId, cycleNumber) as Array<{ innings: number; highlights_json: string }>;

    const highlights = summaryRows.map((s) => ({
      innings: Number(s.innings),
      highlights: JSON.parse(s.highlights_json) as string[],
    }));

    const outcomeText = row.outcome_text ? String(row.outcome_text) : null;
    const effectiveStatus: MatchStatus =
      source !== 'simulated' &&
      (source === 'cricsheet' || (status === 'active' && isEndedOutcomeText(outcomeText)))
        ? 'completed'
        : status;
    const winProbability = this.computeWinProbability(
      teamA,
      teamB,
      innings,
      runs,
      wickets,
      legalBalls,
      maxOvers,
      target,
      effectiveStatus,
      outcomeText
    );

    return {
      id: matchId,
      title: String(row.title),
      teamA,
      teamB,
      venue: String(row.venue || 'Stadium Ground'),
      format,
      source,
      status: effectiveStatus,
      eventName: row.event_name ? String(row.event_name) : null,
      matchDate: row.match_date ? String(row.match_date) : null,
      outcomeText: row.outcome_text ? String(row.outcome_text) : null,
      externalUrl: row.external_url ? String(row.external_url) : null,
      innings,
      maxOvers,
      cycleNumber,
      target,
      runs,
      wickets,
      legalBalls,
      overs,
      runRate,
      requiredRunRate,
      projectedScore,
      lastSeq: Number(lastSeqRow.maxSeq),
      currentOver,
      nextOpenOver,
      currentOverBalls,
      striker: row.striker ? String(row.striker) : null,
      nonStriker: row.non_striker ? String(row.non_striker) : null,
      bowler: row.bowler ? String(row.bowler) : null,
      teamASquad,
      teamBSquad,
      innings1Score,
      highlights,
      liveScoreA,
      liveScoreB,
      liveBattingTeam,
      replaying: this.replayTimers.has(matchId),
      winProbability,
      activeViewers: this.getViewerCount(matchId),
    };
  }

  getScorecard(matchId: string, externalCards?: CricApiScorecardPayload | null): MatchScorecardDto | null {
    const match = this.getMatchSummary(matchId);
    if (!match) return null;

    if (externalCards && externalCards.inningsCards.length > 0) {
      return { match, inningsCards: externalCards.inningsCards };
    }

    const row = this.getMatchRow(matchId);
    if (row?.external_scorecard_json && typeof row.external_scorecard_json === 'string') {
      try {
        const parsed = JSON.parse(row.external_scorecard_json) as CricApiScorecardPayload;
        if (Array.isArray(parsed.inningsCards) && parsed.inningsCards.length > 0) {
          return { match, inningsCards: parsed.inningsCards };
        }
      } catch {
        // Fallback to local balls
      }
    }

    const inningsNumbers = match.innings === 2 ? [1, 2] : [1];
    const inningsCards = inningsNumbers.map((inn) =>
      this.buildInningsScorecard(match, inn)
    );

    return { match, inningsCards };
  }

  private buildInningsScorecard(match: MatchSummaryDto, innings: number): InningsScorecard {
    const balls = this.getInningsBalls(match.id, match.cycleNumber, innings);
    const battingTeam = innings === 1 ? match.teamA : match.teamB;
    const bowlingTeam = innings === 1 ? match.teamB : match.teamA;

    const batterOrder: string[] = [];
    const batterStats = new Map<
      string,
      { runs: number; balls: number; fours: number; sixes: number; isOut: boolean; dismissal: string }
    >();
    const bowlerOrder: string[] = [];
    const bowlerStats = new Map<
      string,
      { legalBalls: number; runs: number; wickets: number; overRuns: Map<number, { legal: number; conceded: number }> }
    >();

    const fallOfWickets: FallOfWicket[] = [];
    const overWormMap = new Map<number, { runs: number; wickets: number }>();

    let totalRuns = 0;
    let totalWickets = 0;
    let totalLegal = 0;
    let wides = 0;
    let noballs = 0;
    let byes = 0;
    let legbyes = 0;

    let partnershipRuns = 0;
    let partnershipBalls = 0;

    const ensureBatter = (name: string) => {
      if (!batterStats.has(name)) {
        batterOrder.push(name);
        batterStats.set(name, {
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          dismissal: 'not out',
        });
      }
      return batterStats.get(name)!;
    };

    const ensureBowler = (name: string) => {
      if (!bowlerStats.has(name)) {
        bowlerOrder.push(name);
        bowlerStats.set(name, {
          legalBalls: 0,
          runs: 0,
          wickets: 0,
          overRuns: new Map(),
        });
      }
      return bowlerStats.get(name)!;
    };

    for (const b of balls) {
      totalRuns += b.totalRuns;
      if (b.legalBall) totalLegal += 1;

      if (b.extrasType === 'wide') wides += b.extras;
      else if (b.extrasType === 'noball') noballs += b.extras;
      else if (b.extrasType === 'bye') byes += b.extras;
      else if (b.extrasType === 'legbye') legbyes += b.extras;

      const bat = ensureBatter(b.batter);
      ensureBatter(b.nonStriker);

      const isBatRun = b.extrasType !== 'bye' && b.extrasType !== 'legbye' && b.extrasType !== 'wide';
      if (isBatRun) {
        bat.runs += b.runs;
        if (b.runs === 4) bat.fours += 1;
        if (b.runs === 6) bat.sixes += 1;
      }
      if (b.extrasType !== 'wide') {
        bat.balls += 1;
      }

      const bowl = ensureBowler(b.bowler);
      const bowlerConceded =
        b.extrasType === 'bye' || b.extrasType === 'legbye' ? 0 : b.totalRuns;
      bowl.runs += bowlerConceded;
      if (b.legalBall) bowl.legalBalls += 1;

      const ovBucket = bowl.overRuns.get(b.over) || { legal: 0, conceded: 0 };
      if (b.legalBall) ovBucket.legal += 1;
      ovBucket.conceded += bowlerConceded;
      bowl.overRuns.set(b.over, ovBucket);

      const wormPt = overWormMap.get(b.over) || { runs: 0, wickets: 0 };
      wormPt.runs += b.totalRuns;

      partnershipRuns += b.totalRuns;
      if (b.legalBall) partnershipBalls += 1;

      if (b.wicket) {
        totalWickets += 1;
        wormPt.wickets += 1;
        if (b.wicketType !== 'run out') {
          bowl.wickets += 1;
        }
        const outName = b.dismissedBatter || b.batter;
        const outBat = ensureBatter(outName);
        outBat.isOut = true;
        outBat.dismissal = formatDismissal(b);

        fallOfWickets.push({
          wicketNumber: totalWickets,
          score: totalRuns,
          over: `${b.over - 1}.${b.ballInOver}`,
          batter: outName,
          dismissal: outBat.dismissal,
        });

        partnershipRuns = 0;
        partnershipBalls = 0;
      }

      overWormMap.set(b.over, wormPt);
    }

    const batting: BattingRow[] = batterOrder.map((name) => {
      const s = batterStats.get(name)!;
      return {
        name,
        runs: s.runs,
        balls: s.balls,
        fours: s.fours,
        sixes: s.sixes,
        strikeRate: s.balls > 0 ? ((s.runs / s.balls) * 100).toFixed(1) : '0.0',
        isOut: s.isOut,
        dismissal: s.isOut ? s.dismissal : 'not out',
        isStriker:
          innings === match.innings &&
          match.status === 'active' &&
          !s.isOut &&
          match.striker === name,
      };
    });

    const bowling: BowlingRow[] = bowlerOrder.map((name) => {
      const s = bowlerStats.get(name)!;
      let maidens = 0;
      for (const ov of s.overRuns.values()) {
        if (ov.legal === 6 && ov.conceded === 0) maidens += 1;
      }
      return {
        name,
        overs: formatOvers(s.legalBalls),
        legalBalls: s.legalBalls,
        maidens,
        runs: s.runs,
        wickets: s.wickets,
        economy: s.legalBalls > 0 ? ((s.runs / s.legalBalls) * 6).toFixed(2) : '0.00',
      };
    });

    let cumulative = 0;
    const overWorm: OverWormPoint[] = Array.from(overWormMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([over, val]) => {
        cumulative += val.runs;
        return {
          over,
          runs: val.runs,
          cumulativeRuns: cumulative,
          wickets: val.wickets,
        };
      });

    const activePair = batting.filter((b) => !b.isOut).map((b) => b.name).slice(-2);

    return {
      innings,
      battingTeam,
      bowlingTeam,
      runs: totalRuns,
      wickets: totalWickets,
      overs: formatOvers(totalLegal),
      runRate: totalLegal > 0 ? ((totalRuns / totalLegal) * 6).toFixed(2) : '0.00',
      extras: {
        total: wides + noballs + byes + legbyes,
        wides,
        noballs,
        byes,
        legbyes,
      },
      batting,
      bowling,
      fallOfWickets,
      currentPartnership:
        innings === match.innings && match.status === 'active' && activePair.length >= 1
          ? { runs: partnershipRuns, balls: partnershipBalls, batters: activePair }
          : null,
      overWorm,
    };
  }

  pruneDemoHistory(): number {
    const row = this.getMatchRow('demo');
    if (!row) return 0;
    const currentCycle = Number(row.cycle_number || 1);
    const keepFromCycle = Math.max(1, currentCycle - 1);
    const delBalls = this.db
      .prepare("DELETE FROM balls WHERE match_id = 'demo' AND cycle_number < ?")
      .run(keepFromCycle);
    this.db
      .prepare("DELETE FROM innings_summaries WHERE match_id = 'demo' AND cycle_number < ?")
      .run(keepFromCycle);
    return Number(delBalls.changes || 0);
  }

  recordBall(
    matchId: string,
    input?: SimulateBallInput
  ): { ball: BallDto; inningsEnded: boolean; cycleCompleted: boolean } {
    const matchRow = this.getMatchRow(matchId);
    if (!matchRow) {
      throw Object.assign(new Error(`Match ${matchId} not found`), { status: 404 });
    }

    let cycleNumber = Number(matchRow.cycle_number);
    let innings = Number(matchRow.innings);
    const maxOvers = Number(matchRow.max_overs);
    let target =
      matchRow.target !== null && matchRow.target !== undefined ? Number(matchRow.target) : null;

    if (matchRow.status === 'upcoming') {
      this.db.prepare("UPDATE matches SET status = 'active' WHERE id = ?").run(matchId);
    }

    if (matchRow.status === 'completed' && matchId === 'demo') {
      cycleNumber += 1;
      innings = 1;
      target = null;
      const squadA = parseJsonArray(matchRow.team_a_squad_json, DEFAULT_SQUADS.mi);
      const squadB = parseJsonArray(matchRow.team_b_squad_json, DEFAULT_SQUADS.csk);
      this.db
        .prepare(
          `UPDATE matches
           SET status = 'active', innings = 1, cycle_number = ?, target = NULL,
               striker = ?, non_striker = ?, bowler = ?
           WHERE id = ?`
        )
        .run(cycleNumber, squadA[0], squadA[1], squadB[squadB.length - 1], matchId);
      // Keep demo DB payload tiny & fast while preserving strictly increasing seq
      const keepFromCycle = Math.max(1, cycleNumber - 1);
      this.db
        .prepare('DELETE FROM balls WHERE match_id = ? AND cycle_number < ?')
        .run(matchId, keepFromCycle);
      this.db
        .prepare('DELETE FROM innings_summaries WHERE match_id = ? AND cycle_number < ?')
        .run(matchId, keepFromCycle);
    } else if (matchRow.status === 'completed') {
      throw Object.assign(new Error('Match is already completed'), { status: 409 });
    }

    const existingBalls = this.getInningsBalls(matchId, cycleNumber, innings);
    const currentRuns = existingBalls.reduce((s, b) => s + b.totalRuns, 0);
    const currentWickets = existingBalls.filter((b) => b.wicket).length;
    const legalBallsSoFar = existingBalls.filter((b) => b.legalBall).length;

    const overNum = Math.floor(legalBallsSoFar / 6) + 1;
    const ballInOver = (legalBallsSoFar % 6) + 1;

    const squadA = parseJsonArray(matchRow.team_a_squad_json, DEFAULT_SQUADS.mi);
    const squadB = parseJsonArray(matchRow.team_b_squad_json, DEFAULT_SQUADS.csk);
    const batters = innings === 1 ? squadA : squadB;
    const bowlersPool = (innings === 1 ? squadB : squadA).slice(-5);

    const activeStriker =
      input?.batter ||
      (matchRow.striker ? String(matchRow.striker) : batters[Math.min(currentWickets, batters.length - 2)]);
    const activeNonStriker =
      input?.nonStriker ||
      (matchRow.non_striker
        ? String(matchRow.non_striker)
        : batters[Math.min(currentWickets + 1, batters.length - 1)]);
    const activeBowler =
      input?.bowler ||
      (matchRow.bowler ? String(matchRow.bowler) : bowlersPool[(overNum - 1) % bowlersPool.length]);

    const generated = this.generateDelivery(
      activeStriker,
      activeNonStriker,
      activeBowler,
      input
    );

    const lastSeqRow = this.db
      .prepare('SELECT COALESCE(MAX(seq), 0) as maxSeq FROM balls WHERE match_id = ?')
      .get(matchId) as { maxSeq: number };
    const nextSeq = Number(lastSeqRow.maxSeq) + 1;

    const placeholderBall: BallDto = {
      id: 0,
      matchId,
      seq: nextSeq,
      cycleNumber,
      innings,
      over: overNum,
      ballInOver,
      legalBall: generated.legalBall,
      runs: generated.runs,
      extras: generated.extras,
      extrasType: generated.extrasType,
      totalRuns: generated.runs + generated.extras,
      wicket: generated.wicket,
      wicketType: generated.wicketType,
      fielder: generated.fielder,
      dismissedBatter: generated.wicket ? generated.batter : null,
      shotZone: generated.shotZone,
      batter: generated.batter,
      nonStriker: generated.nonStriker,
      bowler: generated.bowler,
      commentary: '',
      createdAt: new Date().toISOString(),
    };

    const instantCommentary = buildDeterministicCommentary(placeholderBall);

    const insertRes = this.db
      .prepare(
        `INSERT INTO balls (
          match_id, seq, cycle_number, innings, over_num, ball_in_over, legal_ball,
          runs, extras, extras_type, wicket, wicket_type, fielder, dismissed_batter, shot_zone,
          batter, non_striker, bowler, commentary
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        matchId,
        nextSeq,
        cycleNumber,
        innings,
        overNum,
        ballInOver,
        generated.legalBall ? 1 : 0,
        generated.runs,
        generated.extras,
        generated.extrasType,
        generated.wicket ? 1 : 0,
        generated.wicketType,
        generated.fielder,
        generated.wicket ? generated.batter : null,
        generated.shotZone,
        generated.batter,
        generated.nonStriker,
        generated.bowler,
        instantCommentary
      );

    const insertedRow = this.db
      .prepare('SELECT * FROM balls WHERE id = ?')
      .get(insertRes.lastInsertRowid) as Record<string, unknown>;
    const ball = mapBallRow(insertedRow);

    // Real cricket strike rotation & next batter selection
    const updatedLegalBalls = legalBallsSoFar + (ball.legalBall ? 1 : 0);
    const updatedRuns = currentRuns + ball.totalRuns;
    const updatedWickets = currentWickets + (ball.wicket ? 1 : 0);
    const overJustFinished = ball.legalBall && updatedLegalBalls % 6 === 0;

    let nextStriker = generated.batter;
    let nextNonStriker = generated.nonStriker;

    if (ball.wicket) {
      const usedBatters = new Set<string>([generated.batter, generated.nonStriker]);
      for (const prev of existingBalls) {
        usedBatters.add(prev.batter);
        usedBatters.add(prev.nonStriker);
      }
      const incoming = batters.find((p) => !usedBatters.has(p));
      if (incoming) nextStriker = incoming;
    } else if (generated.runs % 2 === 1) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }

    let nextBowler = generated.bowler;
    if (overJustFinished) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      nextBowler = bowlersPool[Math.floor(updatedLegalBalls / 6) % bowlersPool.length];
    }

    this.db
      .prepare('UPDATE matches SET striker = ?, non_striker = ?, bowler = ? WHERE id = ?')
      .run(nextStriker, nextNonStriker, nextBowler, matchId);

    this.broadcast({ type: 'ball', ...ball });
    this.queueCommentary(ball);

    const inningsEnded =
      updatedLegalBalls >= maxOvers * 6 ||
      updatedWickets >= 10 ||
      (innings === 2 && target !== null && updatedRuns >= target);

    if (overJustFinished || inningsEnded) {
      this.scoreOverPredictions(matchId, cycleNumber, innings, overNum);
    }

    let cycleCompleted = false;
    if (inningsEnded) {
      this.queueInningsSummary(String(matchRow.title), matchId, cycleNumber, innings);

      if (innings === 1) {
        const newTarget = updatedRuns + 1;
        const inn2Batters = squadB;
        const inn2Bowlers = squadA.slice(-5);
        this.db
          .prepare(
            `UPDATE matches
             SET innings = 2, target = ?, striker = ?, non_striker = ?, bowler = ?
             WHERE id = ?`
          )
          .run(newTarget, inn2Batters[0], inn2Batters[1], inn2Bowlers[0], matchId);
      } else {
        this.db.prepare("UPDATE matches SET status = 'completed' WHERE id = ?").run(matchId);
        cycleCompleted = true;
      }
    }

    this.onBallSettled(matchId, ball);
    return { ball, inningsEnded, cycleCompleted };
  }

  private generateDelivery(
    batter: string,
    nonStriker: string,
    bowler: string,
    input?: SimulateBallInput
  ) {
    const zones = ['Cover', 'Mid-Wicket', 'Long-On', 'Square Leg', 'Fine Leg', 'Straight'];

    if (
      input &&
      (input.runs !== undefined || input.wicket !== undefined || input.extrasType)
    ) {
      const extrasType = input.extrasType || null;
      const legalBall = extrasType !== 'wide' && extrasType !== 'noball';
      const rawRuns = Math.max(0, Math.min(6, Number(input.runs ?? 0)));

      let runs = rawRuns;
      let extras = 0;
      if (extrasType === 'wide') {
        runs = 0;
        extras = 1 + rawRuns;
      } else if (extrasType === 'noball') {
        extras = 1;
      } else if (extrasType === 'bye' || extrasType === 'legbye') {
        runs = 0;
        extras = Math.max(1, rawRuns);
      }

      const wicket = Boolean(input.wicket);
      const wicketType = wicket ? input.wicketType || 'caught' : null;
      const shotZone = input.shotZone || (rawRuns > 0 && !extrasType ? zones[rawRuns % zones.length] : null);
      return {
        batter,
        nonStriker,
        bowler,
        runs,
        extras,
        extrasType,
        legalBall,
        wicket,
        wicketType,
        fielder: input.fielder || null,
        shotZone,
      };
    }

    const roll = Math.random();
    if (roll < 0.05) {
      return {
        batter,
        nonStriker,
        bowler,
        runs: 0,
        extras: 1,
        extrasType: 'wide' as ExtrasType,
        legalBall: false,
        wicket: false,
        wicketType: null,
        fielder: null,
        shotZone: null,
      };
    }
    if (roll < 0.11) {
      const types = ['caught', 'bowled', 'lbw', 'caught behind'];
      return {
        batter,
        nonStriker,
        bowler,
        runs: 0,
        extras: 0,
        extrasType: null,
        legalBall: true,
        wicket: true,
        wicketType: types[Math.floor(Math.random() * types.length)],
        fielder: null,
        shotZone: null,
      };
    }
    if (roll < 0.36) {
      return {
        batter,
        nonStriker,
        bowler,
        runs: 0,
        extras: 0,
        extrasType: null,
        legalBall: true,
        wicket: false,
        wicketType: null,
        fielder: null,
        shotZone: null,
      };
    }
    if (roll < 0.68) {
      return {
        batter,
        nonStriker,
        bowler,
        runs: 1,
        extras: 0,
        extrasType: null,
        legalBall: true,
        wicket: false,
        wicketType: null,
        fielder: null,
        shotZone: zones[Math.floor(Math.random() * zones.length)],
      };
    }
    if (roll < 0.78) {
      return {
        batter,
        nonStriker,
        bowler,
        runs: 2,
        extras: 0,
        extrasType: null,
        legalBall: true,
        wicket: false,
        wicketType: null,
        fielder: null,
        shotZone: zones[Math.floor(Math.random() * zones.length)],
      };
    }
    if (roll < 0.91) {
      return {
        batter,
        nonStriker,
        bowler,
        runs: 4,
        extras: 0,
        extrasType: null,
        legalBall: true,
        wicket: false,
        wicketType: null,
        fielder: null,
        shotZone: zones[Math.floor(Math.random() * zones.length)],
      };
    }
    return {
      batter,
      nonStriker,
      bowler,
      runs: 6,
      extras: 0,
      extrasType: null,
      legalBall: true,
      wicket: false,
      wicketType: null,
      fielder: null,
      shotZone: zones[Math.floor(Math.random() * zones.length)],
    };
  }

  private queueCommentary(ball: BallDto): void {
    setImmediate(async () => {
      try {
        const commentary = await generateBallCommentary(ball);
        if (commentary && commentary !== ball.commentary) {
          this.db
            .prepare('UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?')
            .run(commentary, ball.matchId, ball.seq);
          this.broadcast({
            type: 'commentary',
            matchId: ball.matchId,
            seq: ball.seq,
            commentary,
          });
        }
      } catch {
        // Non-blocking fallback already stored
      }
    });
  }

  private queueInningsSummary(
    matchTitle: string,
    matchId: string,
    cycleNumber: number,
    innings: number
  ): void {
    setImmediate(async () => {
      try {
        const facts = this.computeFactContextForInnings(matchId, matchTitle, cycleNumber, innings);
        const highlights = await generateInningsSummary(
          matchTitle,
          innings,
          facts.runs,
          facts.wickets,
          facts.overs,
          facts.topScorer,
          facts.topBowler,
          facts.totalSixes,
          facts.totalFours
        );

        this.db
          .prepare(
            `INSERT OR REPLACE INTO innings_summaries (match_id, cycle_number, innings, highlights_json)
             VALUES (?, ?, ?, ?)`
          )
          .run(matchId, cycleNumber, innings, JSON.stringify(highlights));

        this.broadcast({
          type: 'summary',
          matchId,
          innings,
          highlights,
        });
      } catch {
        // Best-effort async summary
      }
    });
  }

  submitPrediction(
    userId: number,
    matchId: string,
    innings: number,
    over: number,
    bucket: Bucket
  ): { id: number; matchId: string; innings: number; over: number; bucket: Bucket } {
    const matchRow = this.getMatchRow(matchId);
    if (!matchRow) {
      throw Object.assign(new Error('Match not found'), { status: 404 });
    }
    const cycleNumber = Number(matchRow.cycle_number);
    const currentInnings = Number(matchRow.innings);
    const maxOvers = Number(matchRow.max_overs);

    if (innings < 1 || innings > 2 || over < 1 || over > maxOvers) {
      throw Object.assign(
        new Error(`Invalid innings or over (allowed overs: 1-${maxOvers})`),
        { status: 400 }
      );
    }

    if (innings < currentInnings) {
      throw Object.assign(new Error(`Innings ${innings} is already completed`), { status: 409 });
    }

    const overStarted = this.db
      .prepare(
        'SELECT 1 FROM balls WHERE match_id = ? AND cycle_number = ? AND innings = ? AND over_num = ? LIMIT 1'
      )
      .get(matchId, cycleNumber, innings, over);

    if (overStarted) {
      throw Object.assign(
        new Error(`Over ${over} has already started; predictions are locked`),
        { status: 409 }
      );
    }

    const duplicate = this.db
      .prepare(
        'SELECT id FROM predictions WHERE user_id = ? AND match_id = ? AND cycle_number = ? AND innings = ? AND over_num = ?'
      )
      .get(userId, matchId, cycleNumber, innings, over);

    if (duplicate) {
      throw Object.assign(
        new Error(`You already predicted for innings ${innings}, over ${over}`),
        { status: 409 }
      );
    }

    const res = this.db
      .prepare(
        `INSERT INTO predictions (user_id, match_id, cycle_number, innings, over_num, bucket)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(userId, matchId, cycleNumber, innings, over, bucket);

    return {
      id: Number(res.lastInsertRowid),
      matchId,
      innings,
      over,
      bucket,
    };
  }

  scoreOverPredictions(matchId: string, cycleNumber: number, innings: number, overNum: number): void {
    const overBalls = this.db
      .prepare(
        'SELECT runs, extras FROM balls WHERE match_id = ? AND cycle_number = ? AND innings = ? AND over_num = ?'
      )
      .all(matchId, cycleNumber, innings, overNum) as Array<{ runs: number; extras: number }>;

    if (overBalls.length === 0) return;

    const totalOverRuns = overBalls.reduce((sum, b) => sum + Number(b.runs) + Number(b.extras), 0);
    const actualBucket = bucketForRuns(totalOverRuns);

    const pending = this.db
      .prepare(
        'SELECT id, bucket FROM predictions WHERE match_id = ? AND cycle_number = ? AND innings = ? AND over_num = ? AND scored = 0'
      )
      .all(matchId, cycleNumber, innings, overNum) as Array<{ id: number; bucket: Bucket }>;

    if (pending.length === 0) return;

    const updateStmt = this.db.prepare(
      'UPDATE predictions SET points = ?, scored = 1 WHERE id = ?'
    );
    for (const p of pending) {
      updateStmt.run(scoreBucket(p.bucket, actualBucket), p.id);
    }

    this.broadcast({
      type: 'prediction_scored',
      matchId,
      innings,
      over: overNum,
      actualBucket,
      totalOverRuns,
    });
  }

  getLeaderboard(matchId: string): LeaderboardEntry[] {
    const rows = this.db
      .prepare(
        `SELECT
          u.id as user_id,
          u.name as name,
          COALESCE(SUM(CASE WHEN p.scored = 1 THEN p.points ELSE 0 END), 0) as points,
          COALESCE(SUM(CASE WHEN p.scored = 1 AND p.points = 10 THEN 1 ELSE 0 END), 0) as exact_hits,
          COUNT(p.id) as predictions_count
        FROM predictions p
        JOIN users u ON u.id = p.user_id
        WHERE p.match_id = ?
        GROUP BY u.id, u.name
        ORDER BY points DESC, exact_hits DESC, predictions_count DESC, u.id ASC`
      )
      .all(matchId) as Array<{
      user_id: number;
      name: string;
      points: number;
      exact_hits: number;
      predictions_count: number;
    }>;

    return rows.map((r) => ({
      userId: Number(r.user_id),
      name: String(r.name),
      points: Number(r.points),
      exactHits: Number(r.exact_hits),
      predictionsCount: Number(r.predictions_count),
    }));
  }

  getUserPredictions(userId: number, matchId: string) {
    const matchRow = this.getMatchRow(matchId);
    if (!matchRow) return [];
    const cycleNumber = Number(matchRow.cycle_number);
    return this.db
      .prepare(
        `SELECT id, innings, over_num as "over", bucket, points, scored, created_at as createdAt
         FROM predictions
         WHERE user_id = ? AND match_id = ? AND cycle_number = ?
         ORDER BY innings ASC, over_num ASC`
      )
      .all(userId, matchId, cycleNumber);
  }

  getFactContext(matchId: string): MatchFactContext | null {
    const summary = this.getMatchSummary(matchId);
    if (!summary) return null;

    const row = this.getMatchRow(matchId);
    if (row?.external_scorecard_json && typeof row.external_scorecard_json === 'string') {
      try {
        const parsed = JSON.parse(row.external_scorecard_json) as CricApiScorecardPayload;
        const activeCard =
          parsed.inningsCards[summary.innings - 1] ||
          parsed.inningsCards[parsed.inningsCards.length - 1];
        if (activeCard) {
          const batters: BatterStat[] = activeCard.batting
            .map((b) => ({
              name: b.name,
              runs: b.runs,
              balls: b.balls,
              fours: b.fours,
              sixes: b.sixes,
              strikeRate: b.strikeRate,
            }))
            .sort((a, b) => b.runs - a.runs || a.balls - b.balls);
          const bowlers: BowlerStat[] = activeCard.bowling
            .map((bw) => ({
              name: bw.name,
              wickets: bw.wickets,
              runsConceded: bw.runs,
              legalBalls: bw.legalBalls,
              overs: bw.overs,
              economy: bw.economy,
            }))
            .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);
          const totalFours = batters.reduce((s, b) => s + b.fours, 0);
          const totalSixes = batters.reduce((s, b) => s + b.sixes, 0);
          return {
            title: summary.title,
            venue: summary.venue,
            format: summary.format,
            innings: summary.innings,
            runs: summary.runs,
            wickets: summary.wickets,
            overs: summary.overs,
            runRate: summary.runRate,
            requiredRunRate: summary.requiredRunRate,
            projectedScore: summary.projectedScore,
            target: summary.target,
            ballsRemaining: Math.max(0, summary.maxOvers * 6 - summary.legalBalls),
            totalBallsRecorded: Math.max(summary.legalBalls, 1),
            totalFours,
            totalSixes,
            topScorer: batters[0] || null,
            topBowler: bowlers[0] || null,
            batters,
            bowlers,
            currentPartnership: activeCard.currentPartnership
              ? `${activeCard.currentPartnership.batters.join(' & ')}`
              : null,
            winProbability: summary.winProbability,
            lastBallSummary: summary.outcomeText,
          };
        }
      } catch {
        // Fallback to balls
      }
    }

    return this.computeFactContextForInnings(
      matchId,
      summary.title,
      summary.cycleNumber,
      summary.innings,
      summary.maxOvers,
      summary.target,
      summary.venue,
      summary.format,
      summary.winProbability
    );
  }

  private computeFactContextForInnings(
    matchId: string,
    title: string,
    cycleNumber: number,
    innings: number,
    maxOvers = 5,
    target: number | null = null,
    venue = 'Stadium Ground',
    format = 'T20',
    winProbability: WinProbability = {
      teamAProb: 50,
      teamBProb: 50,
      favorite: '',
      summary: '',
    }
  ): MatchFactContext {
    const balls = this.getInningsBalls(matchId, cycleNumber, innings);
    const runs = balls.reduce((s, b) => s + b.totalRuns, 0);
    const wickets = balls.filter((b) => b.wicket).length;
    const legalBalls = balls.filter((b) => b.legalBall).length;
    const overs = formatOvers(legalBalls);
    const runRate = legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : '0.00';

    const batterMap = new Map<string, { runs: number; balls: number; fours: number; sixes: number }>();
    const bowlerMap = new Map<string, { wickets: number; runsConceded: number; legalBalls: number }>();

    let totalFours = 0;
    let totalSixes = 0;
    let partnershipRuns = 0;
    let partnershipBalls = 0;

    for (const b of balls) {
      if (b.runs === 4) totalFours += 1;
      if (b.runs === 6) totalSixes += 1;

      const bat = batterMap.get(b.batter) || { runs: 0, balls: 0, fours: 0, sixes: 0 };
      if (b.extrasType !== 'bye' && b.extrasType !== 'legbye' && b.extrasType !== 'wide') {
        bat.runs += b.runs;
        if (b.runs === 4) bat.fours += 1;
        if (b.runs === 6) bat.sixes += 1;
      }
      if (b.extrasType !== 'wide') bat.balls += 1;
      batterMap.set(b.batter, bat);

      const bowl = bowlerMap.get(b.bowler) || { wickets: 0, runsConceded: 0, legalBalls: 0 };
      const bowlRuns = b.extrasType === 'bye' || b.extrasType === 'legbye' ? 0 : b.totalRuns;
      bowl.runsConceded += bowlRuns;
      if (b.legalBall) bowl.legalBalls += 1;
      if (b.wicket && b.wicketType !== 'run out') bowl.wickets += 1;
      bowlerMap.set(b.bowler, bowl);

      if (b.wicket) {
        partnershipRuns = 0;
        partnershipBalls = 0;
      } else {
        partnershipRuns += b.totalRuns;
        if (b.legalBall) partnershipBalls += 1;
      }
    }

    const batters: BatterStat[] = Array.from(batterMap.entries())
      .map(([name, s]) => ({
        name,
        runs: s.runs,
        balls: s.balls,
        fours: s.fours,
        sixes: s.sixes,
        strikeRate: s.balls > 0 ? ((s.runs / s.balls) * 100).toFixed(1) : '0.0',
      }))
      .sort((a, b) => b.runs - a.runs || a.balls - b.balls);

    const bowlers: BowlerStat[] = Array.from(bowlerMap.entries())
      .map(([name, s]) => ({
        name,
        wickets: s.wickets,
        runsConceded: s.runsConceded,
        legalBalls: s.legalBalls,
        overs: formatOvers(s.legalBalls),
        economy: s.legalBalls > 0 ? ((s.runsConceded / s.legalBalls) * 6).toFixed(2) : '0.00',
      }))
      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);

    const lastBall = balls[balls.length - 1];
    const lastBallSummary = lastBall
      ? `Seq #${lastBall.seq} (${lastBall.over - 1}.${lastBall.ballInOver}): ${lastBall.commentary}`
      : null;

    const ballsRemaining = Math.max(0, maxOvers * 6 - legalBalls);
    const requiredRunRate =
      innings === 2 && target !== null && ballsRemaining > 0
        ? (((Math.max(0, target - runs)) / ballsRemaining) * 6).toFixed(2)
        : null;
    const projectedScore =
      innings === 1 && legalBalls > 0
        ? Math.round((runs / legalBalls) * (maxOvers * 6))
        : null;

    return {
      title,
      venue,
      format,
      innings,
      runs,
      wickets,
      overs,
      runRate,
      requiredRunRate,
      projectedScore,
      target,
      ballsRemaining,
      totalBallsRecorded: balls.length,
      totalFours,
      totalSixes,
      topScorer: batters[0] || null,
      topBowler: bowlers[0] || null,
      batters,
      bowlers,
      currentPartnership: lastBall
        ? `${partnershipRuns} runs (${partnershipBalls} balls)`
        : null,
      winProbability,
      lastBallSummary,
    };
  }
}
