'use client';

import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Sliders, TrendingUp } from 'lucide-react';
import type { MatchSummaryDto } from '@/lib/api';
import { SpotlightCard } from './SpotlightCard';

interface WhatIfLabProps {
  match: MatchSummaryDto;
}

export function WhatIfLab({ match }: WhatIfLabProps) {
  const [extraRuns3Ov, setExtraRuns3Ov] = useState(28);
  const [wicketsLost, setWicketsLost] = useState(1);

  if (match.status === 'completed') {
    return (
      <SpotlightCard className="overflow-hidden p-0">
        <div className="border-b border-white/[0.08] bg-white/[0.02] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-boundary/15 text-boundary">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
              <h3 className="font-display text-base font-extrabold uppercase tracking-wider text-white">
                Final Result Locked
              </h3>
            </div>
            <span className="rounded-full border border-boundary/35 bg-boundary/10 px-2.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-boundary">
              Ended
            </span>
          </div>
        </div>

        <div className="space-y-3 p-4">
          <p className="rounded-xl border border-boundary/30 bg-boundary/10 px-3.5 py-2.5 text-xs font-semibold text-amber-100">
            {match.outcomeText || 'Match completed — official final state preserved.'}
          </p>

          <div className="grid grid-cols-3 gap-2 text-center font-mono">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-400">Score</p>
              <p className="mt-0.5 font-display text-xl font-bold text-white tabular-nums">
                {match.runs}/{match.wickets}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-400">Overs</p>
              <p className="mt-0.5 font-display text-xl font-bold text-telemetry tabular-nums">
                {match.overs}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-400">Run Rate</p>
              <p className="mt-0.5 font-display text-xl font-bold text-floodlight tabular-nums">
                {match.runRate}
              </p>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-400">
            Live momentum simulation runs on active matches (switch to <strong className="text-boundary">Live Sim</strong> to test 3-over scenarios).
          </p>
        </div>
      </SpotlightCard>
    );
  }

  const totalBalls = match.maxOvers * 6;
  const simBallsAdd = Math.min(18, Math.max(0, totalBalls - match.legalBalls));
  const simLegalBalls = match.legalBalls + simBallsAdd;
  const simRuns = match.runs + extraRuns3Ov;
  const simWickets = Math.min(10, match.wickets + wicketsLost);

  const simCrr = simLegalBalls > 0 ? ((simRuns / simLegalBalls) * 6).toFixed(2) : '0.00';
  const simProjected =
    simLegalBalls > 0 ? Math.round((simRuns / simLegalBalls) * totalBalls) : simRuns;

  const ballsLeftAfter = Math.max(0, totalBalls - simLegalBalls);
  const isChasing = match.innings === 2 && match.target !== null;
  const simNeeded = isChasing ? Math.max(0, match.target! - simRuns) : null;
  const simRrr =
    isChasing && ballsLeftAfter > 0 && simNeeded !== null
      ? ((simNeeded / ballsLeftAfter) * 6).toFixed(2)
      : null;

  let simProbB = match.winProbability.teamBProb;
  if (isChasing && match.target !== null) {
    if (simRuns >= match.target) simProbB = 99;
    else if (simWickets >= 10 || ballsLeftAfter === 0) simProbB = 2;
    else {
      const rrrNum = Number(simRrr || 0);
      const crrNum = Number(simCrr);
      simProbB = Math.round(
        Math.max(4, Math.min(96, 55 + (crrNum - rrrNum) * 5.5 - simWickets * 4.5))
      );
    }
  } else {
    const par = match.maxOvers === 50 ? 5.6 : 8.2;
    const simProbA = Math.round(
      Math.max(12, Math.min(88, 50 + (Number(simCrr) - par) * 4 - simWickets * 3))
    );
    simProbB = 100 - simProbA;
  }

  const battingTeam = match.innings === 1 ? match.teamA : match.teamB;
  const baseFavProb =
    match.innings === 1 ? match.winProbability.teamAProb : match.winProbability.teamBProb;
  const simFavProb = match.innings === 1 ? 100 - simProbB : simProbB;
  const probDelta = simFavProb - baseFavProb;

  return (
    <SpotlightCard className="overflow-hidden p-0">
      <div className="border-b border-white/[0.08] bg-white/[0.02] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-boundary/15 text-boundary">
              <Sliders className="h-3.5 w-3.5" />
            </span>
            <h3 className="font-display text-base font-extrabold uppercase tracking-wider text-white">
              What-If Lab
            </h3>
          </div>
          <span className="rounded-full border border-boundary/30 bg-boundary/10 px-2.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-boundary">
            Next 3 Overs
          </span>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-400">
          Model how {battingTeam}&apos;s next 18 balls shift win probability and run rate.
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        {/* Scenario Preset Chips */}
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: 'Blitz 42/0', r: 42, w: 0 },
            { label: 'Steady 24/1', r: 24, w: 1 },
            { label: 'Collapse 12/3', r: 12, w: 3 },
          ].map((preset) => {
            const active = extraRuns3Ov === preset.r && wicketsLost === preset.w;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setExtraRuns3Ov(preset.r);
                  setWicketsLost(preset.w);
                }}
                className={`rounded-xl border py-1.5 font-mono text-[10px] font-bold transition ${
                  active
                    ? 'border-floodlight bg-floodlight/15 text-floodlight'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Sliders */}
        <div className="space-y-3 rounded-xl border border-white/[0.08] bg-obsidian/70 p-3">
          <div>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="text-slate-300">Runs added</span>
              <span className="font-mono font-bold text-floodlight">+{extraRuns3Ov}</span>
            </div>
            <input
              id="whatif-runs-slider"
              name="extraRuns3Ov"
              type="range"
              min={0}
              max={54}
              value={extraRuns3Ov}
              onChange={(e) => setExtraRuns3Ov(Number(e.target.value))}
              className="w-full accent-[#B4F53A]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="text-slate-300">Wickets lost</span>
              <span className="font-mono font-bold text-wicket">+{wicketsLost}</span>
            </div>
            <input
              id="whatif-wickets-slider"
              name="wicketsLost"
              type="range"
              min={0}
              max={5}
              value={wicketsLost}
              onChange={(e) => setWicketsLost(Number(e.target.value))}
              className="w-full accent-[#EF4444]"
            />
          </div>
        </div>

        {/* Projected Outcome & Win Prob Delta */}
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              <TrendingUp className="h-3 w-3 text-floodlight" /> Win Probability Shift
            </span>
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                probDelta >= 0
                  ? 'bg-floodlight/15 text-floodlight'
                  : 'bg-wicket/15 text-red-300'
              }`}
            >
              {probDelta >= 0 ? (
                <ArrowUpRight className="h-3 w-3" />
              ) : (
                <ArrowDownRight className="h-3 w-3" />
              )}
              {probDelta >= 0 ? `+${probDelta}%` : `${probDelta}%`}
            </span>
          </div>

          <div className="mb-2 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                probDelta >= 0
                  ? 'bg-gradient-to-r from-emerald-500 to-floodlight'
                  : 'bg-gradient-to-r from-amber-500 to-wicket'
              }`}
              style={{ width: `${simFavProb}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono">
            <div>
              <p className="text-[9px] uppercase text-slate-500">After 3ov</p>
              <p className="text-sm font-bold text-white tabular-nums">
                {simRuns}/{simWickets}
              </p>
            </div>
            <div>
              <p className="text-[9px] uppercase text-slate-500">Sim CRR</p>
              <p className="text-sm font-bold text-telemetry tabular-nums">{simCrr}</p>
            </div>
            <div>
              <p className="text-[9px] uppercase text-slate-500">
                {isChasing ? 'Sim RRR' : 'Projected'}
              </p>
              <p className="text-sm font-bold text-floodlight tabular-nums">
                {isChasing ? simRrr || '—' : simProjected}
              </p>
            </div>
          </div>
        </div>
      </div>
    </SpotlightCard>
  );
}
