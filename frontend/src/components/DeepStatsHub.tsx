'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Flame,
  Search,
  Swords,
  TrendingUp,
  Users,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  apiRequest,
  type BallDto,
  type MatchScorecardDto,
  type MatchSummaryDto,
  type PlayerLeadersDto,
  type PlayerSearchHit,
} from '@/lib/api';
import { SpotlightCard } from './SpotlightCard';

interface MatchAnalyticsViewProps {
  match: MatchSummaryDto;
  scorecard: MatchScorecardDto | null;
  balls: BallDto[];
  onSelectPlayer: (name: string) => void;
  onSpeakOver?: (fromSeq: number) => void;
}

interface PhaseBucket {
  label: string;
  range: string;
  runs: number;
  wickets: number;
  balls: number;
  fours: number;
  sixes: number;
  dots: number;
}

function computePhases(balls: BallDto[], innings: number, maxOvers: number): PhaseBucket[] {
  const innBalls = balls.filter(
    (b) =>
      b.innings === innings &&
      b.bowler !== 'ESPNcricinfo RSS' &&
      b.bowler !== 'CricketData API'
  );
  const ppEnd = maxOvers === 50 ? 10 : maxOvers <= 10 ? 3 : 6;
  const midEnd = maxOvers === 50 ? 40 : maxOvers <= 10 ? 7 : 15;

  const phases: PhaseBucket[] = [
    { label: 'Powerplay', range: `Ov 1–${ppEnd}`, runs: 0, wickets: 0, balls: 0, fours: 0, sixes: 0, dots: 0 },
    { label: 'Middle Overs', range: `Ov ${ppEnd + 1}–${midEnd}`, runs: 0, wickets: 0, balls: 0, fours: 0, sixes: 0, dots: 0 },
    { label: 'Death Overs', range: `Ov ${midEnd + 1}–${maxOvers}`, runs: 0, wickets: 0, balls: 0, fours: 0, sixes: 0, dots: 0 },
  ];

  for (const b of innBalls) {
    const idx = b.over <= ppEnd ? 0 : b.over <= midEnd ? 1 : 2;
    const p = phases[idx];
    p.runs += b.totalRuns;
    if (b.wicket) p.wickets += 1;
    if (b.legalBall) p.balls += 1;
    if (b.runs === 4) p.fours += 1;
    if (b.runs === 6) p.sixes += 1;
    if (b.totalRuns === 0 && !b.wicket) p.dots += 1;
  }

  return phases;
}

function computePartnerships(balls: BallDto[], innings: number) {
  const innBalls = [...balls]
    .filter(
      (b) =>
        b.innings === innings &&
        b.bowler !== 'ESPNcricinfo RSS' &&
        b.bowler !== 'CricketData API'
    )
    .sort((a, b) => a.seq - b.seq);

  const stands: Array<{
    wicketNum: number;
    batters: string;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
  }> = [];

  let curRuns = 0;
  let curBalls = 0;
  let cur4 = 0;
  let cur6 = 0;
  let wktIdx = 1;
  const pairSet = new Set<string>();

  for (const b of innBalls) {
    pairSet.add(b.batter);
    if (b.nonStriker) pairSet.add(b.nonStriker);
    curRuns += b.totalRuns;
    if (b.legalBall) curBalls += 1;
    if (b.runs === 4) cur4 += 1;
    if (b.runs === 6) cur6 += 1;

    if (b.wicket) {
      stands.push({
        wicketNum: wktIdx,
        batters: Array.from(pairSet).slice(-2).join(' & '),
        runs: curRuns,
        balls: curBalls,
        fours: cur4,
        sixes: cur6,
      });
      wktIdx += 1;
      curRuns = 0;
      curBalls = 0;
      cur4 = 0;
      cur6 = 0;
      pairSet.clear();
    }
  }

  if (curBalls > 0 || curRuns > 0) {
    stands.push({
      wicketNum: wktIdx,
      batters: Array.from(pairSet).slice(-2).join(' & '),
      runs: curRuns,
      balls: curBalls,
      fours: cur4,
      sixes: cur6,
    });
  }

  return stands;
}

export function MatchAnalyticsView({
  match,
  scorecard,
  balls,
  onSelectPlayer,
  onSpeakOver,
}: MatchAnalyticsViewProps) {
  const realBalls = useMemo(
    () =>
      balls.filter(
        (b) =>
          b.bowler !== 'ESPNcricinfo RSS' &&
          b.bowler !== 'CricketData API' &&
          (b.cycleNumber === undefined || b.cycleNumber === match.cycleNumber)
      ),
    [balls, match.cycleNumber]
  );

  const [selectedInn, setSelectedInn] = useState<number>(match.innings === 2 ? 2 : 1);

  const inn1Phases = useMemo(
    () => computePhases(realBalls, 1, match.maxOvers),
    [realBalls, match.maxOvers]
  );
  const inn2Phases = useMemo(
    () => computePhases(realBalls, 2, match.maxOvers),
    [realBalls, match.maxOvers]
  );

  const matchups = useMemo(() => {
    const map = new Map<
      string,
      {
        batter: string;
        bowler: string;
        innings: number;
        runs: number;
        balls: number;
        fours: number;
        sixes: number;
        dots: number;
        outs: number;
      }
    >();
    for (const b of realBalls) {
      if (b.innings !== selectedInn) continue;
      const key = `${b.batter}__${b.bowler}`;
      const cur = map.get(key) || {
        batter: b.batter,
        bowler: b.bowler,
        innings: b.innings,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dots: 0,
        outs: 0,
      };
      cur.runs += b.runs;
      if (b.extrasType !== 'wide') cur.balls += 1;
      if (b.runs === 4) cur.fours += 1;
      if (b.runs === 6) cur.sixes += 1;
      if (b.totalRuns === 0 && !b.wicket) cur.dots += 1;
      if (b.wicket && b.wicketType !== 'run out') cur.outs += 1;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .filter((m) => m.balls >= 3)
      .sort((a, b) => b.runs + b.outs * 12 - (a.runs + a.outs * 12) || b.balls - a.balls)
      .slice(0, 12);
  }, [realBalls, selectedInn]);

  const partnerships = useMemo(
    () => computePartnerships(realBalls, selectedInn),
    [realBalls, selectedInn]
  );
  const maxStandRuns = Math.max(15, ...partnerships.map((p) => p.runs));

  const turningOvers = useMemo(() => {
    const byOver = new Map<
      string,
      {
        innings: number;
        over: number;
        runs: number;
        wickets: number;
        fours: number;
        sixes: number;
        firstSeq: number;
        summary: string;
      }
    >();

    for (const b of realBalls) {
      const key = `${b.innings}-${b.over}`;
      const cur = byOver.get(key) || {
        innings: b.innings,
        over: b.over,
        runs: 0,
        wickets: 0,
        fours: 0,
        sixes: 0,
        firstSeq: b.seq,
        summary: `${b.bowler} to ${b.batter}`,
      };
      cur.runs += b.totalRuns;
      if (b.wicket) cur.wickets += 1;
      if (b.runs === 4) cur.fours += 1;
      if (b.runs === 6) cur.sixes += 1;
      byOver.set(key, cur);
    }

    return Array.from(byOver.values())
      .filter((o) => o.runs >= 10 || o.wickets >= 1)
      .sort((a, b) => b.runs + b.wickets * 10 - (a.runs + a.wickets * 10))
      .slice(0, 8);
  }, [realBalls]);

  if (realBalls.length === 0) {
    return (
      <SpotlightCard className="p-8 text-center">
        <Activity className="mx-auto h-8 w-8 text-floodlight/60" />
        <h3 className="mt-3 font-display text-2xl font-bold uppercase tracking-wider text-white">
          Select a Full Ball-by-Ball Match for Deep Analytics
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
          This live summary feed only publishes team totals. Pick any Cricsheet match or the Live
          Simulator above to unlock Powerplay/Death splits, Batter vs Bowler matchups, and
          Partnerships.
        </p>
      </SpotlightCard>
    );
  }

  const hasInn2 = realBalls.some((b) => b.innings === 2);

  // Executive KPI Summary across the active match cycle
  const totalMatchRuns = realBalls.reduce((s, b) => s + b.totalRuns, 0);
  const totalMatchLegal = realBalls.filter((b) => b.legalBall).length;
  const totalFoursMatch = realBalls.filter((b) => b.runs === 4).length;
  const totalSixesMatch = realBalls.filter((b) => b.runs === 6).length;
  const boundaryRuns = totalFoursMatch * 4 + totalSixesMatch * 6;
  const boundaryPct = totalMatchRuns > 0 ? Math.round((boundaryRuns / totalMatchRuns) * 100) : 0;
  const totalDotsMatch = realBalls.filter((b) => b.legalBall && b.totalRuns === 0 && !b.wicket).length;
  const dotPct = totalMatchLegal > 0 ? Math.round((totalDotsMatch / totalMatchLegal) * 100) : 0;
  const bestStand = partnerships.reduce(
    (best, cur) => (cur.runs > best.runs ? cur : best),
    { runs: 0, balls: 0, batters: '—', wicketNum: 0, fours: 0, sixes: 0 }
  );
  const matchRr = totalMatchLegal > 0 ? ((totalMatchRuns / totalMatchLegal) * 6).toFixed(2) : '0.00';

  return (
    <div className="space-y-5">
      {/* Executive Match KPI Strip (FotMob / Apple Sports Editorial) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SpotlightCard className="p-4">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Boundary Impact
          </p>
          <p className="mt-1.5 text-2xl font-bold text-white tabular-nums">
            {boundaryPct}%
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-boundary transition-all duration-500"
              style={{ width: `${boundaryPct}%` }}
            />
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-zinc-400">
            {totalFoursMatch}×4 · {totalSixesMatch}×6 ({boundaryRuns}r)
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Dot Ball Pressure
          </p>
          <p className="mt-1.5 text-2xl font-bold text-white tabular-nums">
            {dotPct}%
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-telemetry transition-all duration-500"
              style={{ width: `${dotPct}%` }}
            />
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-zinc-400">
            {totalDotsMatch} dots / {totalMatchLegal} legal
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Top Partnership
          </p>
          <p className="mt-1.5 text-2xl font-bold text-floodlight tabular-nums">
            {bestStand.runs}
            <span className="ml-1 text-xs font-medium text-zinc-400">({bestStand.balls}b)</span>
          </p>
          <p className="mt-2 truncate text-[11px] font-medium text-zinc-300">
            {bestStand.batters}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
            Inn {selectedInn} · {bestStand.fours}×4 · {bestStand.sixes}×6
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Overall Run Rate
          </p>
          <p className="mt-1.5 text-2xl font-bold text-white tabular-nums">
            {matchRr}
            <span className="ml-1 text-xs font-medium text-zinc-400">RPO</span>
          </p>
          <p className="mt-2 font-mono text-[11px] text-zinc-300 tabular-nums">
            {totalMatchRuns} runs in {realBalls.length} deliveries
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
            {match.format} · {match.maxOvers} overs/side
          </p>
        </SpotlightCard>
      </div>

      {/* Phase Dominance Matrix */}
      <SpotlightCard className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-floodlight" />
            <h3 className="text-sm font-bold tracking-tight text-white">
              Phase Dominance Matrix
            </h3>
          </div>
          <span className="font-mono text-[11px] text-zinc-400">
            {match.teamA} vs {match.teamB}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {inn1Phases.map((p1, idx) => {
            const p2 = inn2Phases[idx];
            const rr1 = p1.balls > 0 ? ((p1.runs / p1.balls) * 6).toFixed(2) : '0.00';
            const rr2 = p2 && p2.balls > 0 ? ((p2.runs / p2.balls) * 6).toFixed(2) : '0.00';
            const maxR = Math.max(25, p1.runs, p2?.runs || 0);
            return (
              <div
                key={p1.label}
                className="rounded-tile border border-white/10 bg-obsidian/80 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-base font-bold uppercase tracking-wider text-white">
                    {p1.label}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">{p1.range}</span>
                </div>

                <div className="mt-3 space-y-2.5">
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium text-boundary">{match.teamA}</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {p1.runs}/{p1.wickets} · RR {rr1}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-boundary transition-all duration-500"
                        style={{ width: `${Math.max(4, Math.round((p1.runs / maxR) * 100))}%` }}
                      />
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-slate-400">
                      {p1.fours}×4 · {p1.sixes}×6 · {p1.dots} dots
                    </p>
                  </div>

                  {hasInn2 && p2 && (
                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-floodlight">{match.teamB}</span>
                        <span className="font-mono font-bold text-white tabular-nums">
                          {p2.runs}/{p2.wickets} · RR {rr2}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-floodlight transition-all duration-500"
                          style={{
                            width: `${Math.max(4, Math.round((p2.runs / maxR) * 100))}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                        {p2.fours}×4 · {p2.sixes}×6 · {p2.dots} dots
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </SpotlightCard>

      {/* Innings Selector for Duels & Partnerships */}
      {hasInn2 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Analyze Innings:
          </span>
          {[1, 2].map((inn) => {
            const card = scorecard?.inningsCards.find((c) => c.innings === inn);
            return (
              <button
                key={inn}
                type="button"
                onClick={() => setSelectedInn(inn)}
                className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
                  selectedInn === inn
                    ? 'border-floodlight bg-floodlight text-void'
                    : 'border-white/15 bg-white/[0.04] text-slate-300 hover:border-white/30'
                }`}
              >
                Inn {inn} · {card ? `${card.battingTeam} ${card.runs}/${card.wickets}` : inn}
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Batter vs Bowler Head-to-Head Matchups */}
        <SpotlightCard className="p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 text-boundary" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Batter vs Bowler Matchups
              </h3>
            </div>
            <span className="font-mono text-[10px] text-slate-400">Tap any player for career</span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {matchups.map((d) => {
              const sr = d.balls > 0 ? ((d.runs / d.balls) * 100).toFixed(1) : '0.0';
              return (
                <div
                  key={`${d.batter}-${d.bowler}`}
                  className="rounded-tile border border-white/[0.08] bg-obsidian/75 p-3 transition hover:border-white/20"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(d.batter)}
                      className="truncate font-semibold text-white hover:text-floodlight hover:underline"
                    >
                      {d.batter}
                    </button>
                    <span className="font-mono text-[10px] text-slate-500">vs</span>
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(d.bowler)}
                      className="truncate font-semibold text-telemetry hover:underline"
                    >
                      {d.bowler}
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between font-mono text-xs tabular-nums">
                    <span className="font-bold text-floodlight">
                      {d.runs}({d.balls})
                    </span>
                    <span className="text-slate-300">SR {sr}</span>
                    <div className="flex items-center gap-1 text-[10px]">
                      {d.fours > 0 && (
                        <span className="rounded bg-boundary/20 px-1.5 py-0.5 text-boundary">
                          {d.fours}×4
                        </span>
                      )}
                      {d.sixes > 0 && (
                        <span className="rounded bg-floodlight/20 px-1.5 py-0.5 text-floodlight">
                          {d.sixes}×6
                        </span>
                      )}
                      {d.outs > 0 && (
                        <span className="rounded bg-wicket/25 px-1.5 py-0.5 font-bold text-red-200">
                          {d.outs}W
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </SpotlightCard>

        {/* Partnerships & Momentum Swings */}
        <div className="space-y-5 lg:col-span-5">
          <SpotlightCard className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Users className="h-4 w-4 text-telemetry" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Partnerships Timeline (Inn {selectedInn})
              </h3>
            </div>
            <div className="space-y-2.5">
              {partnerships.map((st) => {
                const rr = st.balls > 0 ? ((st.runs / st.balls) * 6).toFixed(2) : '0.00';
                const pct = Math.max(6, Math.round((st.runs / maxStandRuns) * 100));
                return (
                  <div key={st.wicketNum} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate text-slate-200">
                        <span className="mr-1.5 font-mono text-[10px] text-slate-500">
                          W{st.wicketNum}
                        </span>
                        {st.batters}
                      </span>
                      <span className="font-mono font-bold text-floodlight tabular-nums">
                        {st.runs}({st.balls}) · RR {rr}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-telemetry to-floodlight"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Flame className="h-4 w-4 text-boundary" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Key Turning Overs
              </h3>
            </div>
            <div className="space-y-2">
              {turningOvers.map((ov) => (
                <div
                  key={`${ov.innings}-${ov.over}`}
                  className="flex items-center justify-between gap-2 rounded-tile border border-white/[0.07] bg-obsidian/75 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-white">
                      Inn {ov.innings} · Over {ov.over}
                    </span>
                    <span className="ml-2 font-mono text-floodlight">{ov.runs} runs</span>
                    {ov.wickets > 0 && (
                      <span className="ml-1.5 rounded bg-wicket/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-200">
                        {ov.wickets}W
                      </span>
                    )}
                    <p className="text-[10px] text-slate-400">
                      {ov.fours}×4 · {ov.sixes}×6
                    </p>
                  </div>
                  {onSpeakOver && (
                    <button
                      type="button"
                      onClick={() => onSpeakOver(ov.firstSeq)}
                      className="inline-flex items-center gap-1 rounded-full border border-floodlight/35 bg-floodlight/10 px-2.5 py-1 text-[10px] font-semibold text-floodlight hover:bg-floodlight/20"
                    >
                      <Volume2 className="h-3 w-3" /> Hear Over
                    </button>
                  )}
                </div>
              ))}
            </div>
          </SpotlightCard>
        </div>
      </div>
    </div>
  );
}

export function PlayerStatsHub({
  onSelectPlayer,
}: {
  onSelectPlayer: (name: string) => void;
}) {
  const [leaders, setLeaders] = useState<PlayerLeadersDto | null>(null);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchHit[]>([]);
  const [playerA, setPlayerA] = useState<PlayerSearchHit | null>(null);
  const [playerB, setPlayerB] = useState<PlayerSearchHit | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<PlayerLeadersDto>('/api/players/leaders')
      .then((res) => {
        if (!active) return;
        setLeaders(res);
        if (res.topRunScorers.length >= 2) {
          setPlayerA(res.topRunScorers[0]);
          setPlayerB(res.topRunScorers[1]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<{ players: PlayerSearchHit[] }>(
      `/api/players?q=${encodeURIComponent(query.trim())}`
    )
      .then((res) => {
        if (active) setSearchResults(res.players);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [query]);

  const comparePool = useMemo(() => {
    const combined = [
      ...(leaders?.topRunScorers || []),
      ...(leaders?.topWicketTakers || []),
      ...searchResults,
    ];
    const seen = new Map<string, PlayerSearchHit>();
    for (const p of combined) {
      if (!seen.has(p.name)) seen.set(p.name, p);
    }
    return Array.from(seen.values());
  }, [leaders, searchResults]);

  const compareRows =
    playerA && playerB
      ? [
          { label: 'Total Runs', a: playerA.runs, b: playerB.runs },
          { label: 'Matches', a: playerA.matches, b: playerB.matches },
          {
            label: 'Strike Rate',
            a: Number(playerA.strikeRate || 0),
            b: Number(playerB.strikeRate || 0),
          },
          { label: 'Sixes Hit', a: playerA.sixes || 0, b: playerB.sixes || 0 },
          { label: 'Wickets', a: playerA.wickets, b: playerB.wickets },
        ]
      : [];

  return (
    <div className="space-y-5">
      {/* Player vs Player Comparator */}
      {playerA && playerB && (
        <SpotlightCard className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-floodlight" />
              <h3 className="font-display text-xl font-bold uppercase tracking-wider text-white">
                Head-to-Head Player Comparison ({leaders?.totalIndexed || 600}+ Real Players)
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              Cricsheet Official Recent Matches
            </span>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-tile border border-boundary/35 bg-boundary/[0.06] p-3">
              <select
                id="compare-player-a"
                name="comparePlayerA"
                aria-label="Compare Player A"
                value={playerA.name}
                onChange={(e) => {
                  const found = comparePool.find((p) => p.name === e.target.value);
                  if (found) setPlayerA(found);
                }}
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-obsidian px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                {comparePool.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} ({p.runs}r · {p.wickets}w)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectPlayer(playerA.name)}
                className="shrink-0 rounded-lg border border-boundary/40 px-2.5 py-1.5 text-[11px] font-semibold text-boundary hover:bg-boundary/15"
              >
                Profile →
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-tile border border-floodlight/35 bg-floodlight/[0.06] p-3">
              <select
                id="compare-player-b"
                name="comparePlayerB"
                aria-label="Compare Player B"
                value={playerB.name}
                onChange={(e) => {
                  const found = comparePool.find((p) => p.name === e.target.value);
                  if (found) setPlayerB(found);
                }}
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-obsidian px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                {comparePool.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} ({p.runs}r · {p.wickets}w)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectPlayer(playerB.name)}
                className="shrink-0 rounded-lg border border-floodlight/40 px-2.5 py-1.5 text-[11px] font-semibold text-floodlight hover:bg-floodlight/15"
              >
                Profile →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            {compareRows.map((row) => {
              const total = Math.max(1, row.a + row.b);
              const pctA = Math.round((row.a / total) * 100);
              return (
                <div
                  key={row.label}
                  className="rounded-tile border border-white/10 bg-obsidian/80 p-3"
                >
                  <p className="text-center font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    {row.label}
                  </p>
                  <div className="mt-1.5 flex items-baseline justify-between font-display text-xl font-bold tabular-nums">
                    <span className="text-boundary">{row.a}</span>
                    <span className="text-floodlight">{row.b}</span>
                  </div>
                  <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="bg-boundary" style={{ width: `${pctA}%` }} />
                    <div className="bg-floodlight" style={{ width: `${100 - pctA}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </SpotlightCard>
      )}

      {/* Tournament Leaders */}
      {leaders && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {[
            {
              title: 'Top Run Scorers',
              accent: 'text-floodlight',
              barCls: 'bg-floodlight',
              items: leaders.topRunScorers,
              metric: (p: PlayerSearchHit) => `${p.runs} runs · SR ${p.strikeRate || '0'}`,
              val: (p: PlayerSearchHit) => p.runs,
            },
            {
              title: 'Top Wicket Takers',
              accent: 'text-telemetry',
              barCls: 'bg-telemetry',
              items: leaders.topWicketTakers,
              metric: (p: PlayerSearchHit) => `${p.wickets} wkts · Econ ${p.economy || '0'}`,
              val: (p: PlayerSearchHit) => p.wickets,
            },
            {
              title: 'Six-Hitting Leaders',
              accent: 'text-boundary',
              barCls: 'bg-boundary',
              items: leaders.topSixHitters,
              metric: (p: PlayerSearchHit) => `${p.sixes || 0} sixes · ${p.fours || 0} fours`,
              val: (p: PlayerSearchHit) => p.sixes || 0,
            },
          ].map((col) => {
            const maxVal = Math.max(1, ...col.items.map(col.val));
            return (
              <SpotlightCard key={col.title} className="p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Award className={`h-4 w-4 ${col.accent}`} />
                  <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                    {col.title}
                  </h3>
                </div>
                <div className="space-y-2.5">
                  {col.items.map((p, idx) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => onSelectPlayer(p.name)}
                      className="block w-full rounded-tile border border-white/[0.06] bg-obsidian/70 p-2.5 text-left transition hover:border-white/20"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-white">
                          <span className="mr-1.5 font-mono text-[10px] text-slate-500">
                            #{idx + 1}
                          </span>
                          {p.name}
                        </span>
                        <span className={`shrink-0 font-mono font-bold tabular-nums ${col.accent}`}>
                          {col.metric(p)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full ${col.barCls}`}
                          style={{
                            width: `${Math.max(8, Math.round((col.val(p) / maxVal) * 100))}%`,
                          }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}

      {/* Full Searchable Real Player Directory */}
      <SpotlightCard className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
              Real Player Career Directory ({leaders?.totalIndexed || searchResults.length} Indexed)
            </h3>
            <p className="text-[11px] text-slate-400">
              Click any player to open their full career breakdown and previous match log
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              id="hub-player-search"
              name="hubPlayerSearch"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter player (e.g. Asif Ali, P Litchfield, Imran Khan)…"
              className="w-full rounded-full border border-white/15 bg-obsidian py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-floodlight focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-white/[0.04] text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Player</th>
                <th className="px-3 py-2.5">Teams</th>
                <th className="px-2 py-2.5 text-right">M</th>
                <th className="px-2 py-2.5 text-right">Runs</th>
                <th className="px-2 py-2.5 text-right">HS</th>
                <th className="px-2 py-2.5 text-right">SR</th>
                <th className="px-2 py-2.5 text-right">6s</th>
                <th className="px-2 py-2.5 text-right">Wkts</th>
                <th className="px-3 py-2.5 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {searchResults.map((p) => (
                <tr
                  key={p.name}
                  onClick={() => onSelectPlayer(p.name)}
                  className="cursor-pointer transition hover:bg-floodlight/[0.06]"
                >
                  <td className="px-3 py-2 font-semibold text-white">{p.name}</td>
                  <td className="max-w-[160px] truncate px-3 py-2 text-[11px] text-slate-400">
                    {p.teams.join(', ')}
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-slate-300 tabular-nums">
                    {p.matches}
                  </td>
                  <td className="px-2 py-2 text-right font-mono font-bold text-floodlight tabular-nums">
                    {p.runs}
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-slate-200 tabular-nums">
                    {p.highScore || '—'}
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-slate-300 tabular-nums">
                    {p.strikeRate || '0.0'}
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-boundary tabular-nums">
                    {p.sixes || 0}
                  </td>
                  <td className="px-2 py-2 text-right font-mono font-bold text-telemetry tabular-nums">
                    {p.wickets}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-300 tabular-nums">
                    {p.economy || '0.00'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
