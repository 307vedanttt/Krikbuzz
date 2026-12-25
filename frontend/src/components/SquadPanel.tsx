'use client';

import { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, LayoutGrid, List, MapPin, Shield, Users } from 'lucide-react';
import type { BallDto, MatchScorecardDto, MatchSummaryDto } from '@/lib/api';
import { SpotlightCard } from './SpotlightCard';

interface SquadPanelProps {
  match: MatchSummaryDto;
  scorecard: MatchScorecardDto | null;
  balls: BallDto[];
  allMatches?: MatchSummaryDto[];
  compact?: boolean;
  onSelectPlayer: (name: string) => void;
  onSelectMatch?: (id: string) => void;
}

type RoleKey = 'ALL' | 'BAT' | 'AR' | 'BOWL' | 'WK';

interface SquadMemberMeta {
  name: string;
  team: string;
  initials: string;
  role: 'BAT' | 'AR' | 'BOWL' | 'WK';
  roleLabel: string;
  isCaptain: boolean;
  isKeeper: boolean;
  onFieldStatus: 'striker' | 'non-striker' | 'bowler' | 'out' | null;
  batLine: string | null;
  bowlLine: string | null;
  runs: number;
  wickets: number;
  mvpScore: number | null;
}

function getTeamMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function getPlayerInitials(name: string): string {
  const cleaned = name.replace(/\([^)]*\)/g, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function buildSquadMembers(
  teamName: string,
  rawSquad: string[],
  scorecard: MatchScorecardDto | null,
  match: MatchSummaryDto,
  balls: BallDto[]
): SquadMemberMeta[] {
  const batMap = new Map<
    string,
    { runs: number; balls: number; fours: number; sixes: number; sr: string; isOut: boolean; dismissal: string }
  >();
  const bowlMap = new Map<
    string,
    { overs: string; runs: number; wickets: number; econ: string }
  >();
  const keeperCandidates = new Set<string>();

  if (scorecard) {
    for (const card of scorecard.inningsCards) {
      if (card.battingTeam === teamName) {
        for (const b of card.batting) {
          batMap.set(b.name, {
            runs: b.runs,
            balls: b.balls,
            fours: b.fours,
            sixes: b.sixes,
            sr: b.strikeRate,
            isOut: b.isOut,
            dismissal: b.dismissal,
          });
        }
      }
      if (card.bowlingTeam === teamName) {
        for (const bw of card.bowling) {
          bowlMap.set(bw.name, {
            overs: bw.overs,
            runs: bw.runs,
            wickets: bw.wickets,
            econ: bw.economy,
          });
        }
      }
    }
  }

  for (const ball of balls) {
    if (ball.wicket && ball.wicketType?.toLowerCase() === 'stumped' && ball.fielder) {
      keeperCandidates.add(ball.fielder);
    }
  }

  const mvpByName = new Map(
    (scorecard?.mvpLeaderboard || []).map((m) => [m.name, m.impactScore])
  );

  // Merge declared squad + anyone who actually batted/bowled for this team
  const orderedNames: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (n: string) => {
    const clean = n.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    orderedNames.push(clean);
  };
  for (const n of rawSquad) pushUnique(n);
  for (const n of batMap.keys()) pushUnique(n);
  for (const n of bowlMap.keys()) pushUnique(n);

  return orderedNames.map((rawName) => {
    const cleanName = rawName.replace(/\((c|wk)\)/gi, '').trim();
    const isCaptain = /\(c\)/i.test(rawName);
    const isKeeper =
      /\(wk\)/i.test(rawName) ||
      keeperCandidates.has(rawName) ||
      keeperCandidates.has(cleanName);

    const bat = batMap.get(rawName) || batMap.get(cleanName);
    const bowl = bowlMap.get(rawName) || bowlMap.get(cleanName);

    const didBat = Boolean(bat);
    const didBowl = Boolean(bowl);

    let role: SquadMemberMeta['role'] = 'BAT';
    let roleLabel = 'Squad Member';
    if (isKeeper) {
      role = 'WK';
      roleLabel = didBowl ? 'Wicketkeeper · Bowler' : 'Wicketkeeper-Batter';
    } else if (didBat && didBowl) {
      role = 'AR';
      roleLabel = 'All-Rounder (Bat & Bowl)';
    } else if (didBowl) {
      role = 'BOWL';
      roleLabel = 'Bowler';
    } else if (didBat) {
      role = 'BAT';
      roleLabel = 'Batter';
    }

    let onFieldStatus: SquadMemberMeta['onFieldStatus'] = null;
    if (match.status === 'active') {
      if (match.striker === rawName || match.striker === cleanName) onFieldStatus = 'striker';
      else if (match.nonStriker === rawName || match.nonStriker === cleanName)
        onFieldStatus = 'non-striker';
      else if (match.bowler === rawName || match.bowler === cleanName) onFieldStatus = 'bowler';
      else if (bat?.isOut) onFieldStatus = 'out';
    } else if (bat?.isOut) {
      onFieldStatus = 'out';
    }

    return {
      name: cleanName,
      team: teamName,
      initials: getPlayerInitials(cleanName),
      role,
      roleLabel,
      isCaptain,
      isKeeper,
      onFieldStatus,
      batLine: bat ? `${bat.runs}(${bat.balls}) · SR ${bat.sr}` : null,
      bowlLine: bowl ? `${bowl.wickets}/${bowl.runs} (${bowl.overs} ov)` : null,
      runs: bat?.runs ?? 0,
      wickets: bowl?.wickets ?? 0,
      mvpScore: mvpByName.get(rawName) ?? mvpByName.get(cleanName) ?? null,
    };
  });
}

function PlayerRow({
  player,
  teamAccent,
  onSelectPlayer,
}: {
  player: SquadMemberMeta;
  teamAccent: 'amber' | 'lime';
  onSelectPlayer: (name: string) => void;
}) {
  const ringCls =
    teamAccent === 'amber'
      ? 'border-boundary/45 bg-boundary/10 text-boundary'
      : 'border-floodlight/45 bg-floodlight/10 text-floodlight';

  return (
    <button
      type="button"
      onClick={() => onSelectPlayer(player.name)}
      className="group flex w-full items-center gap-3.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-left transition-all duration-200 hover:border-white/20 hover:bg-white/[0.055]"
    >
      {/* Circular Avatar Monogram (Google Sports inspired) */}
      <div className="relative shrink-0">
        <div
          className={`flex h-11 w-11 items-center justify-center rounded-full border font-display text-[15px] font-extrabold tracking-wide shadow-inner transition-transform duration-200 group-hover:scale-105 ${ringCls}`}
        >
          {player.initials}
        </div>
        {(player.onFieldStatus === 'striker' ||
          player.onFieldStatus === 'non-striker' ||
          player.onFieldStatus === 'bowler') && (
          <span
            title={
              player.onFieldStatus === 'bowler' ? 'Currently bowling' : 'Currently batting'
            }
            className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-stadium bg-floodlight"
          />
        )}
      </div>

      {/* Name & Role */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[13.5px] font-semibold text-white transition-colors group-hover:text-floodlight">
            {player.name}
          </span>
          {player.isCaptain && (
            <span className="rounded bg-boundary/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-boundary">
              (C)
            </span>
          )}
          {player.isKeeper && (
            <span className="rounded bg-telemetry/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-telemetry">
              (WK)
            </span>
          )}
          {player.onFieldStatus === 'striker' && (
            <span className="rounded bg-floodlight px-1.5 py-0.5 font-mono text-[9px] font-bold text-void">
              BAT*
            </span>
          )}
          {player.onFieldStatus === 'bowler' && (
            <span className="rounded bg-telemetry/25 px-1.5 py-0.5 font-mono text-[9px] font-bold text-telemetry">
              BOWL
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-[11px] text-slate-400">{player.roleLabel}</p>
      </div>

      {/* Live Match Contribution */}
      <div className="shrink-0 text-right font-mono">
        {player.batLine && (
          <p className="text-[11px] font-bold text-white tabular-nums">{player.batLine}</p>
        )}
        {player.bowlLine && (
          <p className="text-[11px] font-semibold text-telemetry tabular-nums">{player.bowlLine}</p>
        )}
        {!player.batLine && !player.bowlLine && (
          <span className="text-[10px] text-slate-500 transition-colors group-hover:text-slate-300">
            Profile →
          </span>
        )}
        {player.mvpScore !== null && player.mvpScore > 0 && (
          <p className="text-[9px] text-floodlight/80 tabular-nums">MVP {player.mvpScore}</p>
        )}
      </div>
    </button>
  );
}

export function SquadPanel({
  match,
  scorecard,
  balls,
  allMatches = [],
  compact = false,
  onSelectPlayer,
  onSelectMatch,
}: SquadPanelProps) {
  const [activeTeam, setActiveTeam] = useState<'A' | 'B'>('A');
  const [roleFilter, setRoleFilter] = useState<RoleKey>('ALL');
  const [sideBySide, setSideBySide] = useState<boolean>(!compact);

  useEffect(() => {
    setActiveTeam('A');
    setRoleFilter('ALL');
  }, [match.id]);

  const squadA = useMemo(
    () => buildSquadMembers(match.teamA, match.teamASquad, scorecard, match, balls),
    [match, scorecard, balls]
  );
  const squadB = useMemo(
    () => buildSquadMembers(match.teamB, match.teamBSquad, scorecard, match, balls),
    [match, scorecard, balls]
  );

  const filterFn = (p: SquadMemberMeta) => roleFilter === 'ALL' || p.role === roleFilter;
  const filteredA = squadA.filter(filterFn);
  const filteredB = squadB.filter(filterFn);
  const activeList = activeTeam === 'A' ? filteredA : filteredB;

  const otherFixtures = useMemo(
    () => allMatches.filter((m) => m.id !== match.id).slice(0, 3),
    [allMatches, match.id]
  );

  const hasAnySquad = squadA.length > 0 || squadB.length > 0;

  return (
    <div className="space-y-4">
      {/* Full Google-Sports-Inspired Matchup Header + Win Probability (hidden in compact tab) */}
      {!compact && (
        <SpotlightCard className="overflow-hidden p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-wider text-floodlight">
              {match.status === 'completed' ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-boundary" />
                  <span className="text-boundary">Match Ended</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 animate-pulse rounded-full bg-floodlight" />
                  {match.status === 'upcoming' ? 'Upcoming Match' : 'Live Match'}
                </>
              )}
              <span className="text-slate-600">·</span>
              <span className="text-slate-300">{match.format}</span>
            </span>
            <span className="inline-flex items-center gap-2 text-[11px] text-slate-400">
              {match.matchDate && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> {match.matchDate}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {match.venue}
              </span>
            </span>
          </div>

          {/* Symmetrical Team Crests + VS */}
          <div className="mt-6 grid grid-cols-3 items-center gap-4 text-center">
            <div className="flex flex-col items-center gap-2">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-boundary/50 bg-gradient-to-br from-boundary/20 to-boundary/5 font-display text-2xl font-extrabold tracking-wider text-boundary shadow-[0_0_28px_-6px_rgba(245,158,11,0.45)] sm:h-20 sm:w-20 sm:text-3xl">
                {getTeamMonogram(match.teamA)}
              </div>
              <p className="text-sm font-bold text-white sm:text-base">{match.teamA}</p>
              {match.innings1Score && (
                <p className="font-mono text-xs text-slate-300 tabular-nums">
                  {match.innings1Score.runs}/{match.innings1Score.wickets} (
                  {match.innings1Score.overs})
                </p>
              )}
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <span className="font-display text-2xl font-extrabold uppercase tracking-widest text-slate-500">
                VS
              </span>
              {match.eventName && (
                <span className="max-w-[200px] truncate rounded-full border border-white/10 bg-white/[0.04] px-3 py-0.5 text-[11px] text-slate-300">
                  {match.eventName}
                </span>
              )}
              {match.outcomeText && (
                <span className="mt-1 text-xs font-semibold text-floodlight">
                  {match.outcomeText}
                </span>
              )}
            </div>

            <div className="flex flex-col items-center gap-2">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-carbon text-2xl font-bold tracking-tight text-white sm:h-20 sm:w-20 sm:text-3xl">
                {getTeamMonogram(match.teamB)}
              </div>
              <p className="text-sm font-bold text-white sm:text-base">{match.teamB}</p>
              {match.innings === 2 && (
                <p className="font-mono text-xs text-slate-300 tabular-nums">
                  {match.runs}/{match.wickets} ({match.overs})
                </p>
              )}
            </div>
          </div>

          {/* Google-Style Win Probability Bar */}
          <div className="mx-auto mt-6 max-w-2xl rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3.5">
            <p className="mb-2 text-center font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
              Win Probability
            </p>
            <div className="mb-2 flex items-baseline justify-between text-xs font-bold">
              <span className="text-boundary">
                {match.teamA}{' '}
                <span className="ml-1 font-mono text-sm tabular-nums">
                  {match.winProbability.teamAProb}%
                </span>
              </span>
              <span className="text-floodlight">
                <span className="mr-1 font-mono text-sm tabular-nums">
                  {match.winProbability.teamBProb}%
                </span>{' '}
                {match.teamB}
              </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-white/[0.06]">
              <div
                className="bg-gradient-to-r from-amber-500 to-boundary transition-all duration-500"
                style={{ width: `${match.winProbability.teamAProb}%` }}
              />
              <div
                className="bg-gradient-to-r from-emerald-400 to-floodlight transition-all duration-500"
                style={{ width: `${match.winProbability.teamBProb}%` }}
              />
            </div>
          </div>

          {/* Other Match Fixtures Strip */}
          {otherFixtures.length > 0 && onSelectMatch && (
            <div className="mt-6 grid grid-cols-1 gap-2.5 border-t border-white/10 pt-4 sm:grid-cols-3">
              {otherFixtures.map((fx) => (
                <button
                  key={fx.id}
                  type="button"
                  onClick={() => onSelectMatch(fx.id)}
                  className="rounded-tile border border-white/[0.08] bg-obsidian/70 px-3 py-2.5 text-left transition hover:border-floodlight/40"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span>{fx.format}</span>
                    <span>{fx.matchDate || fx.status.toUpperCase()}</span>
                  </div>
                  <p className="mt-1 truncate text-xs font-semibold text-white">{fx.title}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-floodlight tabular-nums">
                    {fx.status === 'upcoming'
                      ? 'Starts soon'
                      : `${fx.runs}/${fx.wickets} (${fx.overs} ov)`}
                  </p>
                </button>
              ))}
            </div>
          )}
        </SpotlightCard>
      )}

      {/* Squad Lists Container */}
      <SpotlightCard className={compact ? 'p-3' : 'p-5'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-floodlight" />
            <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
              Playing XI &amp; Squads
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'BAT', 'AR', 'BOWL', 'WK'] as RoleKey[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold transition ${
                  roleFilter === r
                    ? 'border-floodlight bg-floodlight text-void'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                }`}
              >
                {r === 'ALL' ? 'All' : r}
              </button>
            ))}

            {!compact && (
              <button
                type="button"
                onClick={() => setSideBySide((v) => !v)}
                title={sideBySide ? 'Switch to tabbed view' : 'Switch to side-by-side view'}
                className="ml-1 hidden items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-floodlight/40 hover:text-white lg:inline-flex"
              >
                {sideBySide ? (
                  <>
                    <List className="h-3 w-3" /> Tabs
                  </>
                ) : (
                  <>
                    <LayoutGrid className="h-3 w-3" /> Side-by-Side
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {!hasAnySquad ? (
          <div className="mt-4 space-y-3 rounded-tile border border-dashed border-white/15 bg-obsidian/60 p-6 text-center">
            <Shield className="mx-auto h-6 w-6 text-slate-500" />
            <p className="text-xs font-medium text-slate-200">
              Live player names &amp; squads are unavailable for this summary RSS feed.
            </p>
            <p className="mx-auto max-w-md text-[11px] text-slate-400">
              ESPNcricinfo RSS publishes team totals only, and external CricAPI free-tier quota
              is currently exhausted. Pick a verified match below to inspect real squads, batting &amp;
              bowling stats, and career logs:
            </p>
            {onSelectMatch && allMatches.some((m) => m.source === 'cricsheet') && (
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {allMatches
                  .filter((m) => m.source === 'cricsheet')
                  .slice(0, 4)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectMatch(m.id)}
                      className="rounded-full border border-floodlight/40 bg-floodlight/10 px-3 py-1 text-[11px] font-semibold text-floodlight transition hover:bg-floodlight/20"
                    >
                      {m.title}
                    </button>
                  ))}
              </div>
            )}
          </div>
        ) : sideBySide && !compact ? (
          <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div>
              <div className="mb-2.5 flex items-center justify-between border-b-2 border-boundary/70 pb-2">
                <span className="font-display text-base font-bold uppercase tracking-wider text-boundary">
                  {match.teamA} Squad
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {filteredA.length} players
                </span>
              </div>
              <div className="space-y-2">
                {filteredA.map((p) => (
                  <PlayerRow
                    key={`a-${p.name}`}
                    player={p}
                    teamAccent="amber"
                    onSelectPlayer={onSelectPlayer}
                  />
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2.5 flex items-center justify-between border-b-2 border-floodlight/70 pb-2">
                <span className="font-display text-base font-bold uppercase tracking-wider text-floodlight">
                  {match.teamB} Squad
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {filteredB.length} players
                </span>
              </div>
              <div className="space-y-2">
                {filteredB.map((p) => (
                  <PlayerRow
                    key={`b-${p.name}`}
                    player={p}
                    teamAccent="lime"
                    onSelectPlayer={onSelectPlayer}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3">
            {/* Underlined Team Sub-Tabs (matches Google Sports reference) */}
            <div className="mb-3 grid grid-cols-2 border-b border-white/10">
              <button
                type="button"
                onClick={() => setActiveTeam('A')}
                className={`border-b-2 pb-2.5 text-center text-xs font-bold uppercase tracking-wider transition ${
                  activeTeam === 'A'
                    ? 'border-boundary text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {match.teamA} ({squadA.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTeam('B')}
                className={`border-b-2 pb-2.5 text-center text-xs font-bold uppercase tracking-wider transition ${
                  activeTeam === 'B'
                    ? 'border-floodlight text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {match.teamB} ({squadB.length})
              </button>
            </div>

            <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
              {activeList.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-400">
                  No players match the selected role filter.
                </p>
              ) : (
                activeList.map((p) => (
                  <PlayerRow
                    key={`${activeTeam}-${p.name}`}
                    player={p}
                    teamAccent={activeTeam === 'A' ? 'amber' : 'lime'}
                    onSelectPlayer={onSelectPlayer}
                  />
                ))
              )}
            </div>
          </div>
        )}

        <p className="mt-3 border-t border-white/[0.06] pt-2.5 text-[10px] text-slate-500">
          Tap any player card to open full career &amp; previous match records. Role labels reflect
          recorded match activity (Bat / Bowl / AR / WK).
        </p>
      </SpotlightCard>
    </div>
  );
}
