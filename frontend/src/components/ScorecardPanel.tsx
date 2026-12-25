'use client';

import { useEffect, useState } from 'react';
import { Award, BarChart3, TrendingUp, User } from 'lucide-react';
import type { BallDto, InningsScorecard, MatchScorecardDto } from '@/lib/api';
import { PitchTelemetry } from './PitchTelemetry';
import { SpotlightCard } from './SpotlightCard';
import { SquadPanel } from './SquadPanel';

interface ScorecardPanelProps {
  scorecard: MatchScorecardDto | null;
  balls: BallDto[];
  onSelectPlayer: (name: string) => void;
  onOpenPlayersDirectory?: () => void;
}

function WormChart({
  inningsCards,
  maxOvers,
}: {
  inningsCards: InningsScorecard[];
  maxOvers: number;
}) {
  const inn1 = inningsCards[0]?.overWorm || [];
  const inn2 = inningsCards[1]?.overWorm || [];
  if (inn1.length === 0 && inn2.length === 0) {
    return null;
  }

  const width = 360;
  const height = 120;
  const padX = 24;
  const padY = 14;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxRuns = Math.max(
    20,
    ...inn1.map((p) => p.cumulativeRuns),
    ...inn2.map((p) => p.cumulativeRuns)
  );
  const totalOvers = Math.max(maxOvers, inn1.length, inn2.length, 5);

  const toPoints = (pts: typeof inn1) =>
    [
      `${padX},${height - padY}`,
      ...pts.map((p) => {
        const x = padX + (p.over / totalOvers) * plotW;
        const y = height - padY - (p.cumulativeRuns / maxRuns) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }),
    ].join(' ');

  const toAreaPoints = (pts: typeof inn1) => {
    if (pts.length === 0) return '';
    const last = pts[pts.length - 1];
    const lastX = padX + (last.over / totalOvers) * plotW;
    return `${toPoints(pts)} ${lastX.toFixed(1)},${height - padY}`;
  };

  const toCoords = (pts: typeof inn1) =>
    pts.map((p) => ({
      over: p.over,
      wickets: p.wickets,
      runs: p.cumulativeRuns,
      x: padX + (p.over / totalOvers) * plotW,
      y: height - padY - (p.cumulativeRuns / maxRuns) * plotH,
    }));

  return (
    <div className="rounded-tile border border-white/10 bg-obsidian/75 p-4">
      <div className="mb-2.5 flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 font-mono font-semibold uppercase tracking-wider text-slate-200">
          <TrendingUp className="h-3.5 w-3.5 text-floodlight" />
          Run-Rate Worm
        </span>
        <div className="flex items-center gap-3 font-mono text-[10px]">
          {inningsCards[0] && (
            <span className="flex items-center gap-1 text-boundary">
              <span className="h-2 w-2 rounded-full bg-boundary" />
              {inningsCards[0].battingTeam}
            </span>
          )}
          {inningsCards[1] && (
            <span className="flex items-center gap-1 text-floodlight">
              <span className="h-2 w-2 rounded-full bg-floodlight" />
              {inningsCards[1].battingTeam}
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-36 w-full overflow-visible"
        role="img"
        aria-label="Innings cumulative runs worm chart"
      >
        <defs>
          <linearGradient id="wormGrad1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="wormGrad2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B4F53A" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#B4F53A" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75, 1].map((t) => {
          const y = height - padY - t * plotH;
          return (
            <g key={t}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="rgba(255,255,255,0.07)"
                strokeDasharray="3 3"
              />
              <text
                x={2}
                y={y + 3}
                fill="#64748B"
                fontSize="8"
                fontFamily="monospace"
              >
                {Math.round(maxRuns * t)}
              </text>
            </g>
          );
        })}

        {(() => {
          const pts1 = inn1.length > 0 ? toCoords(inn1) : [];
          const pts2 = inn2.length > 0 ? toCoords(inn2) : [];
          const last1 = pts1[pts1.length - 1];
          const last2 = pts2[pts2.length - 1];
          const closeY = Boolean(last1 && last2 && Math.abs(last1.y - last2.y) < 16);
          const y1Label = last1
            ? closeY && last1.y >= (last2?.y ?? last1.y)
              ? Math.min(height - 10, last1.y + 11)
              : Math.max(11, last1.y - 6)
            : 0;
          const y2Label = last2
            ? closeY && last2.y > (last1?.y ?? last2.y)
              ? Math.min(height - 10, last2.y + 11)
              : Math.max(11, last2.y - 6)
            : 0;
          return (
            <>
              {inn1.length > 0 && (
                <>
                  <polygon fill="url(#wormGrad1)" points={toAreaPoints(inn1)} />
                  <polyline
                    className="worm-line-animate"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={toPoints(inn1)}
                  />
                  {pts1
                    .filter((c) => c.wickets > 0)
                    .map((c) => (
                      <circle
                        key={`w1-${c.over}`}
                        cx={c.x}
                        cy={c.y}
                        r="3.2"
                        fill="#EF4444"
                        stroke="#0B0F17"
                        strokeWidth="1.2"
                      />
                    ))}
                  {last1 && (
                    <g>
                      <circle cx={last1.x} cy={last1.y} r="4.5" fill="#F59E0B" fillOpacity="0.3" />
                      <circle cx={last1.x} cy={last1.y} r="2.6" fill="#F59E0B" />
                      <text
                        x={Math.min(width - 26, last1.x + 7)}
                        y={y1Label}
                        fill="#FBBF24"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        {last1.runs}
                      </text>
                    </g>
                  )}
                </>
              )}
              {inn2.length > 0 && (
                <>
                  <polygon fill="url(#wormGrad2)" points={toAreaPoints(inn2)} />
                  <polyline
                    className="worm-line-animate"
                    fill="none"
                    stroke="#B4F53A"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={toPoints(inn2)}
                  />
                  {pts2
                    .filter((c) => c.wickets > 0)
                    .map((c) => (
                      <circle
                        key={`w2-${c.over}`}
                        cx={c.x}
                        cy={c.y}
                        r="3.4"
                        fill="#EF4444"
                        stroke="#0B0F17"
                        strokeWidth="1.2"
                      />
                    ))}
                  {last2 && (
                    <g>
                      <circle cx={last2.x} cy={last2.y} r="5" fill="#B4F53A" fillOpacity="0.3" />
                      <circle cx={last2.x} cy={last2.y} r="2.8" fill="#B4F53A" />
                      <text
                        x={Math.min(width - 26, last2.x + 7)}
                        y={y2Label}
                        fill="#B4F53A"
                        fontSize="9"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        {last2.runs}
                      </text>
                    </g>
                  )}
                </>
              )}
            </>
          );
        })()}

        <text
          x={width - padX - 24}
          y={height - 2}
          fill="#94A3B8"
          fontSize="9"
          fontFamily="monospace"
        >
          {totalOvers} ov
        </text>
      </svg>
    </div>
  );
}

function ManhattanChart({ card }: { card: InningsScorecard | undefined }) {
  const overs = card?.overWorm || [];
  if (overs.length === 0) return null;
  const maxOverRuns = Math.max(10, ...overs.map((o) => o.runs));
  const slice = overs.slice(-20);

  return (
    <div className="rounded-tile border border-white/10 bg-obsidian/75 p-4">
      <div className="mb-3 flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 font-mono font-semibold uppercase tracking-wider text-slate-200">
          <BarChart3 className="h-3.5 w-3.5 text-boundary" />
          Manhattan · Runs / Over
        </span>
        <span className="font-mono text-[10px] text-slate-400">
          {card?.battingTeam} ({slice.length} ov)
        </span>
      </div>

      <div className="flex h-36 items-end justify-center gap-2 pt-5">
        {slice.map((ov, i) => {
          const pct = Math.max(6, Math.round((ov.runs / maxOverRuns) * 100));
          const isBig = ov.runs >= 12;
          return (
            <div
              key={ov.over}
              className="group relative flex h-full max-w-[34px] flex-1 flex-col items-center justify-end"
            >
              {ov.wickets > 0 && (
                <span
                  title={`${ov.wickets} wicket(s) in over ${ov.over}`}
                  className="mb-1 h-2 w-2 rounded-full bg-wicket shadow-[0_0_8px_rgba(239,68,68,0.85)]"
                />
              )}
              <span className="mb-0.5 font-mono text-[8px] font-bold text-slate-300 tabular-nums">
                {ov.runs}
              </span>
              <div
                style={{ height: `${pct}%`, animationDelay: `${i * 35}ms` }}
                title={`Over ${ov.over}: ${ov.runs} runs, ${ov.wickets} wkt`}
                className={`bar-grow w-full rounded-t-md transition-all group-hover:brightness-125 ${
                  ov.wickets > 0
                    ? 'bg-gradient-to-t from-wicket/60 to-red-400'
                    : isBig
                    ? 'bg-gradient-to-t from-floodlight/50 to-floodlight'
                    : 'bg-gradient-to-t from-emerald-600/40 to-telemetry'
                }`}
              />
              <span className="mt-1 font-mono text-[8px] text-slate-500">{ov.over}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ScoringMixBar({ activeBalls }: { activeBalls: BallDto[] }) {
  const realBalls = activeBalls.filter(
    (b) => b.bowler !== 'ESPNcricinfo RSS' && b.bowler !== 'CricketData API'
  );
  if (realBalls.length === 0) return null;

  const dots = realBalls.filter((b) => b.legalBall && b.totalRuns === 0 && !b.wicket).length;
  const singlesTwos = realBalls.filter(
    (b) => !b.extrasType && b.runs > 0 && b.runs < 4
  ).length;
  const fours = realBalls.filter((b) => b.runs === 4).length;
  const sixes = realBalls.filter((b) => b.runs === 6).length;
  const wickets = realBalls.filter((b) => b.wicket).length;
  const total = Math.max(1, dots + singlesTwos + fours + sixes + wickets);

  const items = [
    { label: 'Dots', val: dots, color: 'bg-slate-600', text: 'text-slate-300' },
    { label: '1s–3s', val: singlesTwos, color: 'bg-telemetry', text: 'text-telemetry' },
    { label: '4s', val: fours, color: 'bg-boundary', text: 'text-boundary' },
    { label: '6s', val: sixes, color: 'bg-floodlight', text: 'text-floodlight' },
    { label: 'Wkts', val: wickets, color: 'bg-wicket', text: 'text-red-300' },
  ];

  return (
    <div className="rounded-tile border border-white/10 bg-obsidian/75 p-4">
      <div className="mb-2.5 flex items-center justify-between text-[11px]">
        <span className="font-mono font-semibold uppercase tracking-wider text-slate-200">
          Delivery Distribution
        </span>
        <span className="font-mono text-[10px] text-slate-400">
          {realBalls.length} deliveries
        </span>
      </div>

      <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/[0.06]">
        {items.map((it) => {
          const w = (it.val / total) * 100;
          if (w === 0) return null;
          return (
            <div
              key={it.label}
              className={`${it.color} h-full transition-all duration-700`}
              style={{ width: `${w}%` }}
              title={`${it.label}: ${it.val}`}
            />
          );
        })}
      </div>

      <div className="mt-2.5 grid grid-cols-5 gap-2 text-center font-mono">
        {items.map((it) => (
          <div key={it.label}>
            <p className={`text-sm font-bold tabular-nums ${it.text}`}>{it.val}</p>
            <p className="text-[9px] uppercase tracking-wider text-slate-400">{it.label}</p>
            <p className="text-[8.5px] text-slate-500 tabular-nums">
              {Math.round((it.val / total) * 100)}%
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ScorecardPanel({
  scorecard,
  balls,
  onSelectPlayer,
  onOpenPlayersDirectory,
}: ScorecardPanelProps) {
  const [selectedInnings, setSelectedInnings] = useState<number>(2);
  const [subView, setSubView] = useState<'overview' | 'tables' | 'squads'>('overview');

  const currentMatchId = scorecard?.match.id ?? null;
  const currentMatchInnings = scorecard?.match.innings ?? 2;
  useEffect(() => {
    setSelectedInnings(currentMatchInnings === 2 ? 2 : 1);
  }, [currentMatchId, currentMatchInnings]);

  if (!scorecard) {
    return <SpotlightCard className="h-64 animate-pulse" />;
  }

  const { match, inningsCards } = scorecard;
  const activeCard =
    inningsCards.find((c) => c.innings === selectedInnings) ||
    inningsCards[inningsCards.length - 1];

  const activeBalls = balls.filter(
    (b) =>
      b.innings === (activeCard?.innings || match.innings) &&
      (b.cycleNumber === undefined || b.cycleNumber === match.cycleNumber)
  );

  const topBatter = activeCard?.batting
    ? [...activeCard.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
    : null;
  const topBowler = activeCard?.bowling
    ? [...activeCard.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
    : null;
  const totalFours = activeCard?.batting.reduce((s, b) => s + b.fours, 0) ?? 0;
  const totalSixes = activeCard?.batting.reduce((s, b) => s + b.sixes, 0) ?? 0;

  const realActiveBalls = activeBalls.filter(
    (b) => b.bowler !== 'ESPNcricinfo RSS' && b.bowler !== 'CricketData API'
  );
  const ppEnd = match.maxOvers === 50 ? 10 : match.maxOvers <= 10 ? 3 : 6;
  const midEnd = match.maxOvers === 50 ? 40 : match.maxOvers <= 10 ? 7 : 15;
  const phaseMini = [
    { label: `PP (1–${ppEnd})`, list: realActiveBalls.filter((b) => b.over <= ppEnd) },
    {
      label: `Mid (${ppEnd + 1}–${midEnd})`,
      list: realActiveBalls.filter((b) => b.over > ppEnd && b.over <= midEnd),
    },
    { label: `Death (${midEnd + 1}+)`, list: realActiveBalls.filter((b) => b.over > midEnd) },
  ].map((p) => {
    const r = p.list.reduce((s, b) => s + b.totalRuns, 0);
    const w = p.list.filter((b) => b.wicket).length;
    const lb = p.list.filter((b) => b.legalBall).length;
    return {
      label: p.label,
      runs: r,
      wickets: w,
      rr: lb > 0 ? ((r / lb) * 6).toFixed(1) : '0.0',
      hasData: p.list.length > 0,
    };
  });

  const showOverview = subView === 'overview';
  const showTables = subView === 'tables';

  return (
    <SpotlightCard className="space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-floodlight" />
          <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
            Match Stats
          </h3>
        </div>

        <div className="flex gap-1 rounded-full border border-white/10 bg-obsidian/80 p-0.5">
          {[
            { id: 'overview' as const, label: 'Visuals' },
            { id: 'tables' as const, label: 'Scorecard' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubView(tab.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                subView === tab.id
                  ? 'bg-floodlight text-void'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Innings Selector */}
      <div className="flex gap-2">
        {inningsCards.map((card) => (
          <button
            key={card.innings}
            type="button"
            onClick={() => setSelectedInnings(card.innings)}
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              activeCard?.innings === card.innings
                ? 'border-floodlight/50 bg-floodlight/12 text-floodlight'
                : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/20'
            }`}
          >
            Inn {card.innings}: {card.battingTeam} · {card.runs}/{card.wickets} ({card.overs})
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB: Clean visual charts, KPIs, and 3D Wagon Wheel (no table clutter!) */}
      {showOverview && (
        <div className="space-y-4">
          {/* Quick Innings Leaders */}
          {(topBatter || topBowler) && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {topBatter && (
                <button
                  type="button"
                  onClick={() => onSelectPlayer(topBatter.name)}
                  className="group rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 text-left transition hover:border-floodlight/40"
                >
                  <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    <span className="flex items-center gap-1">
                      <Award className="h-3 w-3 text-boundary" /> Top Batter
                    </span>
                    <span className="font-medium text-emerald-300 group-hover:underline">Stats →</span>
                  </span>
                  <p className="mt-1 truncate text-sm font-bold text-white">{topBatter.name}</p>
                  <p className="mt-0.5 font-mono text-xs text-floodlight tabular-nums">
                    {topBatter.runs}({topBatter.balls}) · SR {topBatter.strikeRate}
                  </p>
                </button>
              )}
              {topBowler && (
                <button
                  type="button"
                  onClick={() => onSelectPlayer(topBowler.name)}
                  className="group rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 text-left transition hover:border-floodlight/40"
                >
                  <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    <span className="flex items-center gap-1">
                      <Award className="h-3 w-3 text-telemetry" /> Top Bowler
                    </span>
                    <span className="font-medium text-emerald-300 group-hover:underline">Stats →</span>
                  </span>
                  <p className="mt-1 truncate text-sm font-bold text-white">{topBowler.name}</p>
                  <p className="mt-0.5 font-mono text-xs text-telemetry tabular-nums">
                    {topBowler.wickets}/{topBowler.runs} ({topBowler.overs}ov · Econ {topBowler.economy})
                  </p>
                </button>
              )}
            </div>
          )}

          {/* Win Probability (live/upcoming only — final result is already shown cleanly in scoreboard header) */}
          {match.status !== 'completed' && (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3">
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                <span className="text-boundary">
                  {match.teamA} <span className="font-mono font-bold">{match.winProbability.teamAProb}%</span>
                </span>
                <span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                  Win Prob
                </span>
                <span className="text-floodlight">
                  <span className="font-mono font-bold">{match.winProbability.teamBProb}%</span> {match.teamB}
                </span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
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
          )}

          {/* Animated Worm + Manhattan */}
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <WormChart inningsCards={inningsCards} maxOvers={match.maxOvers} />
            <ManhattanChart card={activeCard} />
          </div>

          {/* Delivery Distribution */}
          <ScoringMixBar activeBalls={activeBalls} />

          {/* 3D Hawk-Eye Wagon Wheel (without duplicate Manhattan) */}
          <PitchTelemetry
            balls={activeBalls}
            overWorm={activeCard?.overWorm || []}
            hideManhattan
          />

          {/* Compact Phase Scoring */}
          {realActiveBalls.length > 0 && (
            <div className="grid grid-cols-3 gap-2.5">
              {phaseMini.map((ph) => (
                <div
                  key={ph.label}
                  className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-center"
                >
                  <p className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                    {ph.label}
                  </p>
                  <p className="mt-0.5 font-display text-xl font-bold text-white tabular-nums">
                    {ph.hasData ? `${ph.runs}/${ph.wickets}` : '—'}
                  </p>
                  <p className="font-mono text-[10px] text-floodlight">
                    {ph.hasData ? `RR ${ph.rr}` : 'Pending'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SCORECARD TAB: Match MVP + Full Batting & Bowling Tables */}
      {showTables && scorecard.mvpLeaderboard && scorecard.mvpLeaderboard.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
          <div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-slate-400">
            <span className="font-semibold text-telemetry">Match MVP Impact Index</span>
            <span>Bat + Bowl + Field</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {scorecard.mvpLeaderboard.slice(0, 3).map((m, idx) => (
              <button
                key={m.name}
                type="button"
                onClick={() => onSelectPlayer(m.name)}
                className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2 text-left transition hover:border-telemetry/50"
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="text-boundary">#{idx + 1}</span>
                  <span className="font-bold text-telemetry">{m.impactScore}</span>
                </div>
                <p className="mt-0.5 truncate text-[11px] font-semibold text-white">{m.name}</p>
                <p className="truncate font-mono text-[9px] text-slate-400">{m.summary}</p>
              </button>
            ))}
          </div>
        </div>
      )}
      {showTables && activeCard && (
        <div className="space-y-3">
          {activeCard.batting.length === 0 ? (
            <div className="space-y-2.5 rounded-tile border border-dashed border-white/15 bg-obsidian/60 p-4 text-center">
              <p className="text-xs text-slate-300">
                Detailed batter-by-batter card is not provided by this live summary RSS feed.
              </p>
              {onOpenPlayersDirectory && (
                <button
                  type="button"
                  onClick={onOpenPlayersDirectory}
                  className="inline-flex items-center gap-1.5 rounded-full border border-floodlight/40 bg-floodlight/15 px-3 py-1 text-xs font-semibold text-floodlight hover:bg-floodlight/25"
                >
                  <User className="h-3.5 w-3.5" /> Browse Real Player Career Stats
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs">
                <span>
                  Extras: <strong className="font-mono text-white">{activeCard.extras.total}</strong>{' '}
                  <span className="text-slate-400">
                    (wd {activeCard.extras.wides}, nb {activeCard.extras.noballs}, b{' '}
                    {activeCard.extras.byes}, lb {activeCard.extras.legbyes})
                  </span>
                </span>
                <span className="font-mono text-[11px] text-slate-300">
                  4s: <strong className="text-boundary">{totalFours}</strong> · 6s:{' '}
                  <strong className="text-floodlight">{totalSixes}</strong>
                  {activeCard.currentPartnership && (
                    <span className="ml-2 text-floodlight">
                      · P&apos;ship {activeCard.currentPartnership.runs}({activeCard.currentPartnership.balls})
                    </span>
                  )}
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-white/10">
                <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 text-[10px] text-slate-400">
                  <span className="font-semibold uppercase tracking-wider text-slate-300">
                    {activeCard.battingTeam} Batting
                  </span>
                  <span>Tap player for career stats</span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-2.5 py-2">Batter</th>
                      <th className="px-2 py-2 text-right">R</th>
                      <th className="px-2 py-2 text-right">B</th>
                      <th className="px-2 py-2 text-right">4s</th>
                      <th className="px-2 py-2 text-right">6s</th>
                      <th className="px-2.5 py-2 text-right">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {activeCard.batting.map((b) => (
                      <tr key={b.name} className={b.isStriker ? 'bg-floodlight/[0.06]' : ''}>
                        <td className="px-2.5 py-2">
                          <button
                            type="button"
                            onClick={() => onSelectPlayer(b.name)}
                            className="text-left font-medium text-white hover:text-floodlight hover:underline"
                          >
                            {b.name}
                            {b.isStriker && <span className="ml-1 text-floodlight">*</span>}
                          </button>
                          <div className="text-[10px] text-slate-400">{b.dismissal}</div>
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-bold text-white tabular-nums">
                          {b.runs}
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-slate-300 tabular-nums">
                          {b.balls}
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-slate-400 tabular-nums">
                          {b.fours}
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-slate-400 tabular-nums">
                          {b.sixes}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono text-slate-300 tabular-nums">
                          {b.strikeRate}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto rounded-xl border border-white/10">
                <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 text-[10px] text-slate-400">
                  <span className="font-semibold uppercase tracking-wider text-slate-300">
                    {activeCard.bowlingTeam} Bowling
                  </span>
                  <span>Tap bowler for career stats</span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-2.5 py-2">Bowler</th>
                      <th className="px-2 py-2 text-right">O</th>
                      <th className="px-2 py-2 text-right">M</th>
                      <th className="px-2 py-2 text-right">R</th>
                      <th className="px-2 py-2 text-right">W</th>
                      <th className="px-2.5 py-2 text-right">ECON</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {activeCard.bowling.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-4 text-center text-slate-400">
                          No bowlers recorded yet.
                        </td>
                      </tr>
                    ) : (
                      activeCard.bowling.map((bw) => (
                        <tr key={bw.name}>
                          <td className="px-2.5 py-2">
                            <button
                              type="button"
                              onClick={() => onSelectPlayer(bw.name)}
                              className="text-left font-medium text-white hover:text-floodlight hover:underline"
                            >
                              {bw.name}
                            </button>
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-slate-300 tabular-nums">
                            {bw.overs}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-slate-400 tabular-nums">
                            {bw.maidens}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-slate-300 tabular-nums">
                            {bw.runs}
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-bold text-floodlight tabular-nums">
                            {bw.wickets}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono text-slate-300 tabular-nums">
                            {bw.economy}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {activeCard.fallOfWickets.length > 0 && (
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Fall of Wickets
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeCard.fallOfWickets.map((fow) => (
                      <span
                        key={fow.wicketNumber}
                        className="rounded-lg border border-wicket/30 bg-wicket/10 px-2 py-1 font-mono text-[11px] text-red-200"
                      >
                        {fow.wicketNumber}-{fow.score} ({fow.batter}, {fow.over})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Squads Sub-View (Google Sports style Team A / Team B Playing XI) */}
      {subView === 'squads' && (
        <SquadPanel
          match={match}
          scorecard={scorecard}
          balls={balls}
          compact
          onSelectPlayer={onSelectPlayer}
        />
      )}
    </SpotlightCard>
  );
}
