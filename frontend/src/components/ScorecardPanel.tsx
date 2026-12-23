'use client';

import { useState } from 'react';
import { BarChart3, TrendingUp } from 'lucide-react';
import type { InningsScorecard, MatchScorecardDto } from '@/lib/api';

interface ScorecardPanelProps {
  scorecard: MatchScorecardDto | null;
}

function WormChart({ inningsCards, maxOvers }: { inningsCards: InningsScorecard[]; maxOvers: number }) {
  const inn1 = inningsCards[0]?.overWorm || [];
  const inn2 = inningsCards[1]?.overWorm || [];
  if (inn1.length === 0 && inn2.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-400">
        Worm chart unlocks once over 1 deliveries are recorded.
      </p>
    );
  }

  const width = 360;
  const height = 130;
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

  return (
    <div className="rounded-xl border border-white/10 bg-obsidian/70 p-3">
      <div className="mb-2 flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-300">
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
        className="h-32 w-full overflow-visible"
        role="img"
        aria-label="Innings cumulative runs worm chart"
      >
        {[0.25, 0.5, 0.75, 1].map((t) => {
          const y = height - padY - t * plotH;
          return (
            <line
              key={t}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke="rgba(255,255,255,0.07)"
              strokeDasharray="3 3"
            />
          );
        })}

        {inn1.length > 0 && (
          <polyline
            fill="none"
            stroke="#F59E0B"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={toPoints(inn1)}
          />
        )}
        {inn2.length > 0 && (
          <polyline
            fill="none"
            stroke="#A3E635"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={toPoints(inn2)}
          />
        )}

        <text x={padX} y={12} fill="#94A3B8" fontSize="9" fontFamily="monospace">
          {maxRuns}r
        </text>
        <text x={width - padX - 18} y={height - 2} fill="#94A3B8" fontSize="9" fontFamily="monospace">
          {totalOvers}ov
        </text>
      </svg>
    </div>
  );
}

export function ScorecardPanel({ scorecard }: ScorecardPanelProps) {
  const [selectedInnings, setSelectedInnings] = useState<number>(2);

  if (!scorecard) {
    return <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-stadium/80" />;
  }

  const { match, inningsCards } = scorecard;
  const activeCard =
    inningsCards.find((c) => c.innings === selectedInnings) ||
    inningsCards[inningsCards.length - 1];

  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-stadium/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-floodlight" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Broadcast Scorecard
          </h3>
        </div>

        <div className="flex gap-1 rounded-lg border border-white/10 bg-obsidian/70 p-0.5">
          {inningsCards.map((card) => (
            <button
              key={card.innings}
              type="button"
              onClick={() => setSelectedInnings(card.innings)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                activeCard?.innings === card.innings
                  ? 'bg-floodlight text-obsidian'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {card.battingTeam} ({card.runs}/{card.wickets})
            </button>
          ))}
        </div>
      </div>

      {/* Win Probability Meter */}
      <div className="rounded-xl border border-white/10 bg-obsidian/70 p-3">
        <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
          <span className="text-boundary">
            {match.teamA} <span className="font-mono">{match.winProbability.teamAProb}%</span>
          </span>
          <span className="text-[11px] text-slate-400">Win Probability</span>
          <span className="text-floodlight">
            <span className="font-mono">{match.winProbability.teamBProb}%</span> {match.teamB}
          </span>
        </div>
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="bg-boundary transition-all duration-500"
            style={{ width: `${match.winProbability.teamAProb}%` }}
          />
          <div
            className="bg-floodlight transition-all duration-500"
            style={{ width: `${match.winProbability.teamBProb}%` }}
          />
        </div>
        <p className="mt-1.5 text-[11px] text-slate-400">{match.winProbability.summary}</p>
      </div>

      <WormChart inningsCards={inningsCards} maxOvers={match.maxOvers} />

      {activeCard && (
        <div className="space-y-3">
          {/* Partnership + Extras summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs">
            <span>
              Extras: <strong className="font-mono text-white">{activeCard.extras.total}</strong>{' '}
              <span className="text-slate-400">
                (wd {activeCard.extras.wides}, nb {activeCard.extras.noballs}, b {activeCard.extras.byes}, lb{' '}
                {activeCard.extras.legbyes})
              </span>
            </span>
            {activeCard.currentPartnership && (
              <span className="text-floodlight">
                Partnership:{' '}
                <strong className="font-mono">
                  {activeCard.currentPartnership.runs}({activeCard.currentPartnership.balls})
                </strong>
              </span>
            )}
          </div>

          {/* Batting Table */}
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/[0.04] text-[10px] uppercase tracking-wider text-slate-400">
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
                {activeCard.batting.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-slate-400">
                      No batters recorded yet.
                    </td>
                  </tr>
                ) : (
                  activeCard.batting.map((b) => (
                    <tr key={b.name} className={b.isStriker ? 'bg-floodlight/[0.06]' : ''}>
                      <td className="px-2.5 py-2">
                        <div className="font-medium text-white">
                          {b.name}
                          {b.isStriker && <span className="ml-1 text-floodlight">*</span>}
                        </div>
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
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Bowling Table */}
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/[0.04] text-[10px] uppercase tracking-wider text-slate-400">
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
                      <td className="px-2.5 py-2 font-medium text-white">{bw.name}</td>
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

          {/* Fall of Wickets */}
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
        </div>
      )}
    </div>
  );
}
