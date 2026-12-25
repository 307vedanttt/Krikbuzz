export type UserRole = 'fan' | 'admin';
export type Bucket = '0-5' | '6-10' | '11+';
export type MatchFormat = 'BLITZ' | 'T10' | 'T20' | 'ODI';
export type MatchSource = 'simulated' | 'official' | 'cricsheet' | 'cricinfo-rss';
export type MatchStatus = 'upcoming' | 'active' | 'completed';
export type ExtrasType = 'wide' | 'noball' | 'bye' | 'legbye';

export interface LiveWorldScore {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  scoreA: string | null;
  scoreB: string | null;
  battingTeam: string | null;
  isLive: boolean;
  isEnded?: boolean;
  link: string;
  rawText: string;
  updatedAt: string;
}

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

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

export interface MatchMvpRow {
  name: string;
  team: string;
  battingPts: number;
  bowlingPts: number;
  fieldingPts: number;
  impactScore: number;
  summary: string;
}

export interface MatchScorecardDto {
  match: MatchSummaryDto;
  inningsCards: InningsScorecard[];
  mvpLeaderboard?: MatchMvpRow[];
}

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

export interface LeaderboardEntry {
  userId: number;
  name: string;
  points: number;
  exactHits: number;
  predictionsCount: number;
}

export interface UserPrediction {
  id: number;
  innings: number;
  over: number;
  bucket: Bucket;
  points: number | null;
  scored: number;
  createdAt: string;
}

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: number;
  userName: string;
  userRole: string;
  text: string;
  createdAt: string;
}

export interface CrowdReaction {
  id: string;
  matchId: string;
  reaction: 'SIX!' | 'WICKET!' | 'CLUTCH!' | 'THRILLER!';
  userName: string;
  createdAt: string;
}

export interface AskResponse {
  answer: string;
  groundedFacts: string[];
  source: 'llm' | 'grounded-engine';
}

export interface PlayerMatchEntry {
  matchId: string;
  title: string;
  eventName: string;
  venue: string;
  date: string;
  format: string;
  team: string;
  batting: {
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    strikeRate: string;
    dismissal: string;
    notOut: boolean;
  } | null;
  bowling: {
    overs: string;
    wickets: number;
    runsConceded: number;
    economy: string;
  } | null;
}

export interface PlayerProfileDto {
  name: string;
  teams: string[];
  source: string;
  country: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  careerStats: Array<{ fn: string; matchtype: string; stat: string; value: string }>;
  summary: {
    matches: number;
    innings: number;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    highestScore: string;
    average: string;
    strikeRate: string;
    notOuts: number;
    wickets: number;
    runsConceded: number;
    oversBowled: string;
    economy: string;
    bestBowling: string;
  };
  recentMatches: PlayerMatchEntry[];
}

export interface PlayerSearchHit {
  name: string;
  teams: string[];
  matches: number;
  runs: number;
  balls?: number;
  fours?: number;
  sixes?: number;
  strikeRate?: string;
  highScore?: string;
  wickets: number;
  economy?: string;
  oversBowled?: string;
}

export interface PlayerLeadersDto {
  totalIndexed: number;
  topRunScorers: PlayerSearchHit[];
  topWicketTakers: PlayerSearchHit[];
  topSixHitters: PlayerSearchHit[];
}

export function getApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
}

export function getWsBaseUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_WS_URL;
  if (explicit) return explicit.replace(/\/+$/, '');
  const api = getApiBaseUrl();
  return api.replace(/^http/i, 'ws') + '/ws';
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly payload?: Record<string, unknown>
  ) {
    super(message);
  }
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, data);
  }
  return data as T;
}

const OFFLINE_CACHE_KEY = 'krikbuzz_offline_cache_v1';

export interface OfflineMatchCache {
  match: MatchSummaryDto;
  balls: BallDto[];
  scorecard?: MatchScorecardDto | null;
  cachedAt: string;
}

export function saveOfflineCache(
  matchId: string,
  match: MatchSummaryDto,
  balls: BallDto[],
  scorecard?: MatchScorecardDto | null
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      `${OFFLINE_CACHE_KEY}:${matchId}`,
      JSON.stringify({
        match,
        balls: balls.slice(-60),
        scorecard: scorecard ?? null,
        cachedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineCache(matchId: string): OfflineMatchCache | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${OFFLINE_CACHE_KEY}:${matchId}`);
    return raw ? (JSON.parse(raw) as OfflineMatchCache) : null;
  } catch {
    return null;
  }
}
