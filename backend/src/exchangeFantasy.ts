import type { DatabaseSync } from 'node:sqlite';
import type { BallDto, MatchEngine, MatchScorecardDto, MatchSummaryDto } from './matchEngine.js';
import type { PlayerStatsIndex } from './playerStats.js';

export const DEFAULT_VIRTUAL_BALANCE = 10000;

export type ExchangeMarketType =
  | 'match_winner'
  | 'session'
  | 'fast_ball'
  | 'fast_over'
  | 'combo';

export interface BetLegSpec {
  marketType: 'match_winner' | 'session' | 'fast_ball' | 'fast_over';
  side: 'back' | 'lay';
  selectionLabel: string;
  odds: number;
  condition: {
    kind:
      | 'team_win'
      | 'next_ball_dot'
      | 'next_ball_run12'
      | 'next_ball_boundary'
      | 'next_ball_wicket'
      | 'over_under'
      | 'over_over'
      | 'over_boundary'
      | 'over_wicket'
      | 'session_under'
      | 'session_over';
    team?: string;
    innings?: number;
    targetOver?: number;
    line?: number;
  };
}

export interface ExchangeMarketsDto {
  matchId: string;
  isLiveStreamable: boolean;
  disclaimer: string;
  matchWinner: Array<{
    team: string;
    winProb: number;
    backOdds: number;
    layOdds: number;
    backLiquidity: number;
    layLiquidity: number;
  }>;
  fastBall: Array<{
    id: string;
    label: string;
    odds: number;
    kind: BetLegSpec['condition']['kind'];
  }>;
  fastOver: {
    innings: number;
    over: number;
    line: number;
    underOdds: number;
    overOdds: number;
    boundaryOdds: number;
    wicketOdds: number;
  };
  sessionMarket: {
    innings: number;
    targetOver: number;
    label: string;
    line: number;
    underOdds: number;
    overOdds: number;
  };
}

export interface ExchangeBetDto {
  id: number;
  matchId: string;
  marketType: string;
  side: string;
  selectionLabel: string;
  odds: number;
  stake: number;
  liability: number;
  potentialPayout: number;
  entrySeq: number;
  status: 'open' | 'won' | 'lost' | 'cashed_out' | 'void';
  payout: number;
  cashoutQuote: number | null;
  createdAt: string;
  settledAt: string | null;
}

export interface FantasyPlayerDto {
  name: string;
  team: string;
  role: 'BAT' | 'BOWL' | 'AR' | 'WK';
  credits: number;
  careerRuns: number;
  careerWickets: number;
  livePoints: number;
  breakdown: string;
}

export interface FantasyTeamDto {
  id: number;
  userId: number;
  userName: string;
  matchId: string;
  players: string[];
  captain: string;
  viceCaptain: string;
  totalCredits: number;
  totalPoints: number;
  updatedAt: string;
}

export interface MatchMvpRow {
  name: string;
  team: string;
  battingPts: number;
  bowlingPts: number;
  fieldingPts: number;
  impactScore: number;
  summary: string;
}

function roundOdds(n: number, min = 1.08, max = 18.0): number {
  return Number(Math.max(min, Math.min(max, n)).toFixed(2));
}

export function ensureWallet(db: DatabaseSync, userId: number): number {
  const row = db.prepare('SELECT balance FROM wallets WHERE user_id = ?').get(userId) as
    | { balance: number }
    | undefined;
  if (row) return Number(row.balance);
  db.prepare('INSERT INTO wallets (user_id, balance) VALUES (?, ?)').run(
    userId,
    DEFAULT_VIRTUAL_BALANCE
  );
  return DEFAULT_VIRTUAL_BALANCE;
}

export function resetWallet(db: DatabaseSync, userId: number): number {
  ensureWallet(db, userId);
  db.prepare(
    "UPDATE wallets SET balance = ?, updated_at = datetime('now') WHERE user_id = ?"
  ).run(DEFAULT_VIRTUAL_BALANCE, userId);
  return DEFAULT_VIRTUAL_BALANCE;
}

export function buildExchangeMarkets(match: MatchSummaryDto): ExchangeMarketsDto {
  const probA = Math.max(6, Math.min(94, match.winProbability.teamAProb));
  const probB = Math.max(6, Math.min(94, match.winProbability.teamBProb));

  const backA = roundOdds(95 / probA);
  const layA = roundOdds(backA + Math.max(0.04, backA * 0.04), 1.1, 19.5);
  const backB = roundOdds(95 / probB);
  const layB = roundOdds(backB + Math.max(0.04, backB * 0.04), 1.1, 19.5);

  const liqBase = 2500 + (match.lastSeq % 15) * 450;
  const crr = Math.max(5.5, Number(match.runRate || 7.5));
  const nextOver = Math.min(match.maxOvers, match.nextOpenOver);
  const overLine = Math.max(5.5, Math.round(crr) - 0.5);

  const sessionOversAhead = Math.min(match.maxOvers, Math.max(nextOver + 2, 6));
  const oversLeftInBlock = Math.max(
    1,
    sessionOversAhead - Math.floor(match.legalBalls / 6)
  );
  const sessionLine = Math.round(match.runs + crr * oversLeftInBlock) + 0.5;

  return {
    matchId: match.id,
    isLiveStreamable: match.status !== 'completed',
    disclaimer:
      'Virtual Play-Money Exchange (KB Coins) — odds derived live from match win probability & scoring telemetry. No real money.',
    matchWinner: [
      {
        team: match.teamA,
        winProb: probA,
        backOdds: backA,
        layOdds: layA,
        backLiquidity: liqBase + probA * 120,
        layLiquidity: liqBase + probA * 95,
      },
      {
        team: match.teamB,
        winProb: probB,
        backOdds: backB,
        layOdds: layB,
        backLiquidity: liqBase + probB * 120,
        layLiquidity: liqBase + probB * 95,
      },
    ],
    fastBall: [
      { id: 'dot', label: 'Next Ball: Dot (0)', odds: 2.35, kind: 'next_ball_dot' },
      { id: 'run12', label: 'Next Ball: 1 or 2 Runs', odds: 2.15, kind: 'next_ball_run12' },
      { id: 'bnd', label: 'Next Ball: Boundary (4/6)', odds: 4.15, kind: 'next_ball_boundary' },
      { id: 'wkt', label: 'Next Ball: WICKET!', odds: 8.5, kind: 'next_ball_wicket' },
    ],
    fastOver: {
      innings: match.innings,
      over: nextOver,
      line: overLine,
      underOdds: 1.88,
      overOdds: 1.94,
      boundaryOdds: 1.56,
      wicketOdds: 2.85,
    },
    sessionMarket: {
      innings: match.innings,
      targetOver: sessionOversAhead,
      label: `Inn ${match.innings} Score after Over ${sessionOversAhead}`,
      line: sessionLine,
      underOdds: 1.9,
      overOdds: 1.92,
    },
  };
}

export function computeCashoutQuote(
  bet: {
    marketType: string;
    side: string;
    selectionJson: string;
    odds: number;
    stake: number;
    liability: number;
    potentialPayout: number;
    status: string;
  },
  markets: ExchangeMarketsDto
): number | null {
  if (bet.status !== 'open') return null;
  if (bet.marketType === 'fast_ball' || bet.marketType === 'combo') return null;

  let legs: BetLegSpec[] = [];
  try {
    const parsed = JSON.parse(bet.selectionJson) as BetLegSpec | BetLegSpec[];
    legs = Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return Math.round(bet.stake * 0.9);
  }

  const leg = legs[0];
  if (!leg) return null;

  if (bet.marketType === 'match_winner' && leg.condition.team) {
    const row = markets.matchWinner.find((w) => w.team === leg.condition.team);
    if (!row) return null;
    if (bet.side === 'back') {
      const fair = bet.stake * (bet.odds / row.backOdds) * 0.95;
      return Math.max(
        Math.round(bet.stake * 0.12),
        Math.min(Math.round(bet.potentialPayout * 0.93), Math.round(fair))
      );
    }
    // Lay cashout value = original liability minus current cost to close out
    const closeCost = (bet.stake * (bet.odds - 1)) / Math.max(1.08, row.backOdds - 0.05);
    const quote = bet.liability + (bet.stake - closeCost) * 0.92;
    return Math.max(
      Math.round(bet.liability * 0.1),
      Math.min(Math.round(bet.potentialPayout * 0.92), Math.round(quote))
    );
  }

  // Session / fast_over neutral cashout minus 6% exchange spread
  return Math.round(bet.stake * 0.94);
}

export function placeExchangeBet(
  db: DatabaseSync,
  engine: MatchEngine,
  userId: number,
  matchId: string,
  payload: {
    marketType: ExchangeMarketType;
    side: 'back' | 'lay' | 'combo';
    stake: number;
    legs: BetLegSpec[];
  }
): { bet: ExchangeBetDto; balance: number } {
  const match = engine.getMatchSummary(matchId);
  if (!match) {
    throw Object.assign(new Error('Match not found'), { status: 404 });
  }
  if (match.status === 'completed') {
    throw Object.assign(new Error('Match has ended — exchange markets are closed. Pick a live match or Live Sim (2.5s).'), {
      status: 409,
    });
  }

  const stake = Math.floor(Number(payload.stake));
  if (!Number.isFinite(stake) || stake < 10 || stake > 50000) {
    throw Object.assign(new Error('Stake must be between 10 and 50,000 KB Coins'), { status: 400 });
  }
  if (!Array.isArray(payload.legs) || payload.legs.length === 0 || payload.legs.length > 4) {
    throw Object.assign(new Error('Provide 1 to 4 market legs'), { status: 400 });
  }

  const markets = buildExchangeMarkets(match);

  // Re-anchor odds safely on the server
  let combinedOdds = 1;
  const labels: string[] = [];
  for (const leg of payload.legs) {
    combinedOdds *= Math.max(1.05, Math.min(20, Number(leg.odds) || 1.9));
    labels.push(leg.selectionLabel);
  }
  const finalOdds = roundOdds(combinedOdds, 1.05, 50.0);
  const side = payload.legs.length > 1 ? 'combo' : payload.side;
  const liability =
    side === 'lay' ? Math.max(10, Math.round(stake * (finalOdds - 1))) : stake;
  const potentialPayout =
    side === 'lay' ? liability + stake : Math.round(stake * finalOdds);

  db.exec('BEGIN;');
  try {
    const balance = ensureWallet(db, userId);
    if (balance < liability) {
      throw Object.assign(
        new Error(`Insufficient KB Coins (need ${liability}, available ${balance}). Reset wallet anytime!`),
        { status: 400 }
      );
    }

    const nextBalance = balance - liability;
    db.prepare(
      "UPDATE wallets SET balance = ?, updated_at = datetime('now') WHERE user_id = ?"
    ).run(nextBalance, userId);

    const selectionLabel =
      payload.legs.length > 1 ? `Combo (${payload.legs.length}x): ${labels.join(' + ')}` : labels[0];

    const res = db
      .prepare(
        `INSERT INTO exchange_bets (
          user_id, match_id, cycle_number, market_type, side, selection_label,
          selection_json, odds, stake, liability, potential_payout, entry_seq
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        matchId,
        match.cycleNumber,
        payload.legs.length > 1 ? 'combo' : payload.marketType,
        side,
        selectionLabel,
        JSON.stringify(payload.legs),
        finalOdds,
        stake,
        liability,
        potentialPayout,
        match.lastSeq
      );

    db.exec('COMMIT;');

    const row = db.prepare('SELECT * FROM exchange_bets WHERE id = ?').get(res.lastInsertRowid) as Record<
      string,
      unknown
    >;
    return { bet: mapBetRow(row, markets), balance: nextBalance };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function cashoutExchangeBet(
  db: DatabaseSync,
  engine: MatchEngine,
  userId: number,
  betId: number
): { bet: ExchangeBetDto; balance: number } {
  const row = db
    .prepare('SELECT * FROM exchange_bets WHERE id = ? AND user_id = ?')
    .get(betId, userId) as Record<string, unknown> | undefined;
  if (!row) {
    throw Object.assign(new Error('Bet not found'), { status: 404 });
  }
  if (row.status !== 'open') {
    throw Object.assign(new Error('Bet is already settled'), { status: 409 });
  }

  const match = engine.getMatchSummary(String(row.match_id));
  if (!match) {
    throw Object.assign(new Error('Match not found'), { status: 404 });
  }
  const markets = buildExchangeMarkets(match);
  const mapped = mapBetRow(row, markets);
  const quote = mapped.cashoutQuote;
  if (quote === null) {
    throw Object.assign(new Error('Cash Out unavailable for Fast Ball or Combo tickets'), {
      status: 400,
    });
  }

  db.exec('BEGIN;');
  try {
    const balance = ensureWallet(db, userId);
    const nextBalance = balance + quote;
    db.prepare(
      "UPDATE wallets SET balance = ?, updated_at = datetime('now') WHERE user_id = ?"
    ).run(nextBalance, userId);
    db.prepare(
      "UPDATE exchange_bets SET status = 'cashed_out', payout = ?, settled_at = datetime('now') WHERE id = ?"
    ).run(quote, betId);
    db.exec('COMMIT;');

    const updated = db.prepare('SELECT * FROM exchange_bets WHERE id = ?').get(betId) as Record<
      string,
      unknown
    >;
    return { bet: mapBetRow(updated, markets), balance: nextBalance };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

function evaluateLeg(
  leg: BetLegSpec,
  ctx: {
    match: MatchSummaryDto;
    latestBall: BallDto;
    allCycleBalls: BallDto[];
    entrySeq: number;
  }
): 'won' | 'lost' | 'open' {
  const { kind, team, innings, targetOver, line } = leg.condition;
  const { match, latestBall, allCycleBalls, entrySeq } = ctx;

  if (kind.startsWith('next_ball_')) {
    if (latestBall.seq <= entrySeq) return 'open';
    const firstAfter = allCycleBalls.find((b) => b.seq > entrySeq);
    if (!firstAfter) return 'open';
    if (kind === 'next_ball_dot') return firstAfter.totalRuns === 0 && !firstAfter.wicket ? 'won' : 'lost';
    if (kind === 'next_ball_run12') return (firstAfter.runs === 1 || firstAfter.runs === 2) && !firstAfter.wicket ? 'won' : 'lost';
    if (kind === 'next_ball_boundary') return firstAfter.runs === 4 || firstAfter.runs === 6 ? 'won' : 'lost';
    if (kind === 'next_ball_wicket') return firstAfter.wicket ? 'won' : 'lost';
  }

  if (kind === 'over_under' || kind === 'over_over' || kind === 'over_boundary' || kind === 'over_wicket') {
    const inn = innings || 1;
    const ov = targetOver || 1;
    const overBalls = allCycleBalls.filter((b) => b.innings === inn && b.over === ov);
    const legalCount = overBalls.filter((b) => b.legalBall).length;
    const innFinished =
      match.status === 'completed' ||
      match.innings > inn ||
      legalCount >= 6 ||
      allCycleBalls.filter((b) => b.innings === inn && b.wicket).length >= 10;

    if (!innFinished) {
      // Early settle winning boundary/wicket or busted under!
      const overRuns = overBalls.reduce((s, b) => s + b.totalRuns, 0);
      if (kind === 'over_boundary' && overBalls.some((b) => b.runs === 4 || b.runs === 6)) return 'won';
      if (kind === 'over_wicket' && overBalls.some((b) => b.wicket)) return 'won';
      if (kind === 'over_over' && line !== undefined && overRuns > line) return 'won';
      if (kind === 'over_under' && line !== undefined && overRuns > line) return 'lost';
      return 'open';
    }

    const overRuns = overBalls.reduce((s, b) => s + b.totalRuns, 0);
    if (kind === 'over_under') return overRuns < (line ?? 7.5) ? 'won' : 'lost';
    if (kind === 'over_over') return overRuns > (line ?? 7.5) ? 'won' : 'lost';
    if (kind === 'over_boundary') return overBalls.some((b) => b.runs === 4 || b.runs === 6) ? 'won' : 'lost';
    if (kind === 'over_wicket') return overBalls.some((b) => b.wicket) ? 'won' : 'lost';
  }

  if (kind === 'session_under' || kind === 'session_over') {
    const inn = innings || 1;
    const tOver = targetOver || 6;
    const innBalls = allCycleBalls.filter((b) => b.innings === inn);
    const legalInInn = innBalls.filter((b) => b.legalBall).length;
    const wicketsInInn = innBalls.filter((b) => b.wicket).length;
    const sessionReached =
      match.status === 'completed' ||
      match.innings > inn ||
      legalInInn >= tOver * 6 ||
      wicketsInInn >= 10;

    const runsByTarget = innBalls
      .filter((b) => b.over <= tOver)
      .reduce((s, b) => s + b.totalRuns, 0);

    if (!sessionReached) {
      if (kind === 'session_over' && runsByTarget > (line ?? 40)) return 'won';
      if (kind === 'session_under' && runsByTarget > (line ?? 40)) return 'lost';
      return 'open';
    }
    return kind === 'session_over'
      ? runsByTarget > (line ?? 40)
        ? 'won'
        : 'lost'
      : runsByTarget < (line ?? 40)
      ? 'won'
      : 'lost';
  }

  if (kind === 'team_win' && team) {
    if (match.status !== 'completed') return 'open';
    const inn1 = allCycleBalls.filter((b) => b.innings === 1).reduce((s, b) => s + b.totalRuns, 0);
    const inn2 = allCycleBalls.filter((b) => b.innings === 2).reduce((s, b) => s + b.totalRuns, 0);
    let winner: string | null = null;
    if (inn2 > inn1) winner = match.teamB;
    else if (inn1 > inn2) winner = match.teamA;
    else if (match.outcomeText?.toLowerCase().includes(match.teamA.toLowerCase())) winner = match.teamA;
    else if (match.outcomeText?.toLowerCase().includes(match.teamB.toLowerCase())) winner = match.teamB;

    if (!winner) return 'open';
    const backedWon = winner === team;
    return leg.side === 'lay' ? (backedWon ? 'lost' : 'won') : backedWon ? 'won' : 'lost';
  }

  return 'open';
}

export function settleExchangeBetsForMatch(
  db: DatabaseSync,
  engine: MatchEngine,
  matchId: string,
  latestBall: BallDto
): number {
  const openRows = db
    .prepare("SELECT * FROM exchange_bets WHERE match_id = ? AND status = 'open'")
    .all(matchId) as Array<Record<string, unknown>>;
  if (openRows.length === 0) return 0;

  const match = engine.getMatchSummary(matchId);
  if (!match) return 0;

  const allCycleBalls = engine
    .getBallsSince(matchId, 0)
    .filter((b) => b.cycleNumber === match.cycleNumber);

  let settledCount = 0;

  for (const row of openRows) {
    const betCycle = Number(row.cycle_number);
    if (betCycle !== match.cycleNumber) {
      // Previous loop cycle finished -> void safely & refund liability
      db.exec('BEGIN;');
      try {
        const curBal = ensureWallet(db, Number(row.user_id));
        const refund = Number(row.liability);
        db.prepare('UPDATE wallets SET balance = ? WHERE user_id = ?').run(
          curBal + refund,
          Number(row.user_id)
        );
        db.prepare(
          "UPDATE exchange_bets SET status = 'void', payout = ?, settled_at = datetime('now') WHERE id = ?"
        ).run(refund, Number(row.id));
        db.exec('COMMIT;');
        settledCount += 1;
      } catch {
        db.exec('ROLLBACK;');
      }
      continue;
    }

    let legs: BetLegSpec[] = [];
    try {
      const parsed = JSON.parse(String(row.selection_json)) as BetLegSpec | BetLegSpec[];
      legs = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      continue;
    }

    const verdicts = legs.map((leg) =>
      evaluateLeg(leg, {
        match,
        latestBall,
        allCycleBalls,
        entrySeq: Number(row.entry_seq),
      })
    );

    let finalOutcome: 'won' | 'lost' | 'open' = 'open';
    if (verdicts.some((v) => v === 'lost')) {
      finalOutcome = 'lost';
    } else if (verdicts.every((v) => v === 'won')) {
      finalOutcome = 'won';
    }

    if (finalOutcome === 'open') continue;

    const payout = finalOutcome === 'won' ? Number(row.potential_payout) : 0;
    db.exec('BEGIN;');
    try {
      if (payout > 0) {
        const curBal = ensureWallet(db, Number(row.user_id));
        db.prepare(
          "UPDATE wallets SET balance = ?, updated_at = datetime('now') WHERE user_id = ?"
        ).run(curBal + payout, Number(row.user_id));
      }
      db.prepare(
        "UPDATE exchange_bets SET status = ?, payout = ?, settled_at = datetime('now') WHERE id = ?"
      ).run(finalOutcome, payout, Number(row.id));
      db.exec('COMMIT;');
      settledCount += 1;
    } catch {
      db.exec('ROLLBACK;');
    }
  }

  return settledCount;
}

export function listUserBets(
  db: DatabaseSync,
  engine: MatchEngine,
  userId: number,
  matchId: string
): ExchangeBetDto[] {
  const match = engine.getMatchSummary(matchId);
  const markets = match ? buildExchangeMarkets(match) : null;
  const rows = db
    .prepare(
      'SELECT * FROM exchange_bets WHERE user_id = ? AND match_id = ? ORDER BY id DESC LIMIT 30'
    )
    .all(userId, matchId) as Array<Record<string, unknown>>;
  return rows.map((r) => mapBetRow(r, markets));
}

function mapBetRow(
  row: Record<string, unknown>,
  markets: ExchangeMarketsDto | null
): ExchangeBetDto {
  const base = {
    marketType: String(row.market_type),
    side: String(row.side),
    selectionJson: String(row.selection_json),
    odds: Number(row.odds),
    stake: Number(row.stake),
    liability: Number(row.liability),
    potentialPayout: Number(row.potential_payout),
    status: String(row.status) as ExchangeBetDto['status'],
  };
  return {
    id: Number(row.id),
    matchId: String(row.match_id),
    marketType: base.marketType,
    side: base.side,
    selectionLabel: String(row.selection_label),
    odds: base.odds,
    stake: base.stake,
    liability: base.liability,
    potentialPayout: base.potentialPayout,
    entrySeq: Number(row.entry_seq),
    status: base.status,
    payout: Number(row.payout),
    cashoutQuote: markets ? computeCashoutQuote(base, markets) : null,
    createdAt: String(row.created_at),
    settledAt: row.settled_at ? String(row.settled_at) : null,
  };
}

export function computeMatchPlayerMetrics(
  scorecard: MatchScorecardDto,
  balls: BallDto[],
  playerIndex: PlayerStatsIndex
): { pool: FantasyPlayerDto[]; mvpLeaderboard: MatchMvpRow[] } {
  const { match, inningsCards } = scorecard;
  const batMap = new Map<
    string,
    { team: string; runs: number; balls: number; fours: number; sixes: number; isOut: boolean }
  >();
  const bowlMap = new Map<
    string,
    { team: string; wickets: number; maidens: number; runs: number; legalBalls: number }
  >();
  const fieldMap = new Map<string, number>();

  for (const card of inningsCards) {
    for (const b of card.batting) {
      batMap.set(b.name, {
        team: card.battingTeam,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        isOut: b.isOut,
      });
    }
    for (const bw of card.bowling) {
      bowlMap.set(bw.name, {
        team: card.bowlingTeam,
        wickets: bw.wickets,
        maidens: bw.maidens,
        runs: bw.runs,
        legalBalls: bw.legalBalls,
      });
    }
  }

  for (const ball of balls) {
    if (ball.wicket && ball.fielder) {
      fieldMap.set(ball.fielder, (fieldMap.get(ball.fielder) || 0) + 1);
    }
  }

  const candidateNames = new Map<string, string>();
  for (const p of match.teamASquad) candidateNames.set(p, match.teamA);
  for (const p of match.teamBSquad) candidateNames.set(p, match.teamB);
  for (const [n, d] of batMap.entries()) if (!candidateNames.has(n)) candidateNames.set(n, d.team);
  for (const [n, d] of bowlMap.entries()) if (!candidateNames.has(n)) candidateNames.set(n, d.team);

  const pool: FantasyPlayerDto[] = [];
  const mvpLeaderboard: MatchMvpRow[] = [];

  for (const [name, team] of candidateNames.entries()) {
    const bat = batMap.get(name);
    const bowl = bowlMap.get(name);
    const catches = fieldMap.get(name) || 0;

    let batPts = 0;
    if (bat) {
      batPts += bat.runs + bat.fours * 1 + bat.sixes * 2;
      if (bat.runs >= 100) batPts += 16;
      else if (bat.runs >= 50) batPts += 8;
      if (bat.runs === 0 && bat.isOut) batPts -= 2;
    }

    let bowlPts = 0;
    if (bowl) {
      bowlPts += bowl.wickets * 25 + bowl.maidens * 12;
      if (bowl.wickets >= 5) bowlPts += 16;
      else if (bowl.wickets >= 3) bowlPts += 8;
    }

    const fieldPts = catches * 8;
    const livePoints = batPts + bowlPts + fieldPts;

    const search = playerIndex.searchPlayers(name, 1)[0];
    const careerRuns = search?.runs ?? (bat?.runs || 0);
    const careerWickets = search?.wickets ?? (bowl?.wickets || 0);

    const role: FantasyPlayerDto['role'] =
      (bat || careerRuns > 40) && (bowl || careerWickets >= 2)
        ? 'AR'
        : bowl || careerWickets >= 2
        ? 'BOWL'
        : /\(wk\)/i.test(name) || balls.some((b) => b.wicket && b.wicketType?.toLowerCase() === 'stumped' && b.fielder === name)
        ? 'WK'
        : 'BAT';

    const impactRaw = 7.5 + Math.min(3.0, (careerRuns * 0.015 + careerWickets * 0.35 + livePoints * 0.02));
    const credits = Number((Math.round(impactRaw * 2) / 2).toFixed(1));

    const parts: string[] = [];
    if (bat) parts.push(`${bat.runs}(${bat.balls})`);
    if (bowl) parts.push(`${bowl.wickets}/${bowl.runs}`);
    if (catches > 0) parts.push(`${catches}c`);

    pool.push({
      name,
      team,
      role,
      credits,
      careerRuns,
      careerWickets,
      livePoints,
      breakdown: parts.join(' · ') || 'Squad XI',
    });

    if (livePoints > 0 || bat || bowl) {
      const mvpScore = Number(
        (
          (bat ? bat.runs * 1.15 + bat.fours * 1.2 + bat.sixes * 2.5 : 0) +
          (bowl ? bowl.wickets * 22 + bowl.maidens * 10 - bowl.runs * 0.2 : 0) +
          catches * 8
        ).toFixed(1)
      );
      mvpLeaderboard.push({
        name,
        team,
        battingPts: batPts,
        bowlingPts: bowlPts,
        fieldingPts: fieldPts,
        impactScore: mvpScore,
        summary: parts.join(' · ') || 'Played',
      });
    }
  }

  pool.sort((a, b) => b.livePoints - a.livePoints || b.credits - a.credits);
  mvpLeaderboard.sort((a, b) => b.impactScore - a.impactScore);

  return { pool, mvpLeaderboard };
}

export function scoreFantasyTeam(
  players: string[],
  captain: string,
  viceCaptain: string,
  pool: FantasyPlayerDto[]
): number {
  const byName = new Map(pool.map((p) => [p.name, p.livePoints]));
  let total = 0;
  for (const name of players) {
    const base = byName.get(name) ?? 0;
    const mult = name === captain ? 2 : name === viceCaptain ? 1.5 : 1;
    total += base * mult;
  }
  return Number(total.toFixed(1));
}

export function saveFantasyTeam(
  db: DatabaseSync,
  engine: MatchEngine,
  playerIndex: PlayerStatsIndex,
  user: { id: number; name: string },
  matchId: string,
  payload: { players: string[]; captain: string; viceCaptain: string }
): { team: FantasyTeamDto; leaderboard: FantasyTeamDto[] } {
  const scorecard = engine.getScorecard(matchId);
  if (!scorecard) {
    throw Object.assign(new Error('Match not found'), { status: 404 });
  }
  const balls = engine.getBallsSince(matchId, 0).filter((b) => b.cycleNumber === scorecard.match.cycleNumber);
  const { pool } = computeMatchPlayerMetrics(scorecard, balls, playerIndex);

  const uniquePlayers = Array.from(new Set(payload.players || []));
  const targetSize = Math.min(11, pool.length);
  if (targetSize === 0) {
    throw Object.assign(new Error('No squad players available for this match yet.'), { status: 400 });
  }
  if (uniquePlayers.length !== targetSize) {
    throw Object.assign(new Error(`Select exactly ${targetSize} players for your Fantasy XI.`), {
      status: 400,
    });
  }

  const byName = new Map(pool.map((p) => [p.name, p]));
  let totalCredits = 0;
  const teamsPicked = new Set<string>();
  for (const name of uniquePlayers) {
    const p = byName.get(name);
    if (!p) {
      throw Object.assign(new Error(`Invalid player in squad: ${name}`), { status: 400 });
    }
    totalCredits += p.credits;
    teamsPicked.add(p.team);
  }
  totalCredits = Number(totalCredits.toFixed(1));
  if (totalCredits > 100) {
    throw Object.assign(new Error(`Budget exceeded (${totalCredits} / 100.0 credits max).`), {
      status: 400,
    });
  }
  if (pool.some((p) => p.team === scorecard.match.teamA) && pool.some((p) => p.team === scorecard.match.teamB) && teamsPicked.size < 2) {
    throw Object.assign(new Error('Pick at least 1 player from both teams.'), { status: 400 });
  }
  if (!uniquePlayers.includes(payload.captain) || !uniquePlayers.includes(payload.viceCaptain)) {
    throw Object.assign(new Error('Captain and Vice-Captain must be in your 11.'), { status: 400 });
  }
  if (payload.captain === payload.viceCaptain && uniquePlayers.length > 1) {
    throw Object.assign(new Error('Captain and Vice-Captain must be different players.'), {
      status: 400,
    });
  }

  db.prepare(
    `INSERT INTO fantasy_teams (
      user_id, user_name, match_id, cycle_number, players_json, captain, vice_captain, total_credits
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, match_id, cycle_number)
    DO UPDATE SET
      players_json = excluded.players_json,
      captain = excluded.captain,
      vice_captain = excluded.vice_captain,
      total_credits = excluded.total_credits,
      updated_at = datetime('now')`
  ).run(
    user.id,
    user.name,
    matchId,
    scorecard.match.cycleNumber,
    JSON.stringify(uniquePlayers),
    payload.captain,
    payload.viceCaptain,
    totalCredits
  );

  const allTeams = getFantasyLeaderboard(db, engine, playerIndex, matchId, scorecard, pool);
  const mine = allTeams.find((t) => t.userId === user.id)!;
  return { team: mine, leaderboard: allTeams };
}

export function getFantasyLeaderboard(
  db: DatabaseSync,
  engine: MatchEngine,
  playerIndex: PlayerStatsIndex,
  matchId: string,
  precomputedCard?: MatchScorecardDto | null,
  precomputedPool?: FantasyPlayerDto[]
): FantasyTeamDto[] {
  const scorecard = precomputedCard ?? engine.getScorecard(matchId);
  if (!scorecard) return [];
  const pool =
    precomputedPool ??
    computeMatchPlayerMetrics(
      scorecard,
      engine.getBallsSince(matchId, 0).filter((b) => b.cycleNumber === scorecard.match.cycleNumber),
      playerIndex
    ).pool;

  const rows = db
    .prepare('SELECT * FROM fantasy_teams WHERE match_id = ? AND cycle_number = ?')
    .all(matchId, scorecard.match.cycleNumber) as Array<Record<string, unknown>>;

  const mapped: FantasyTeamDto[] = rows.map((r) => {
    const players = JSON.parse(String(r.players_json)) as string[];
    const captain = String(r.captain);
    const viceCaptain = String(r.vice_captain);
    return {
      id: Number(r.id),
      userId: Number(r.user_id),
      userName: String(r.user_name),
      matchId: String(r.match_id),
      players,
      captain,
      viceCaptain,
      totalCredits: Number(r.total_credits),
      totalPoints: scoreFantasyTeam(players, captain, viceCaptain, pool),
      updatedAt: String(r.updated_at),
    };
  });

  mapped.sort((a, b) => b.totalPoints - a.totalPoints);
  return mapped;
}
