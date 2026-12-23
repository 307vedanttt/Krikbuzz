'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Eye, Flame, MapPin, Pause, Play, ShieldAlert, Zap } from 'lucide-react';
import type { BallDto, ExtrasType, MatchSummaryDto } from '@/lib/api';

interface ScoreboardHeroProps {
  match: MatchSummaryDto;
  latestBall: BallDto | null;
  isAdmin: boolean;
  onSimulate: (payload: Record<string, unknown>) => Promise<void>;
  onStartMatch: () => Promise<void>;
  onToggleReplay: (action: 'start' | 'stop') => Promise<void>;
  simulating: boolean;
}

function ballBadgeClass(ball: BallDto): string {
  if (ball.wicket) return 'bg-wicket/20 text-wicket border-wicket/50';
  if (ball.runs === 6) return 'bg-floodlight/20 text-floodlight border-floodlight/50';
  if (ball.runs === 4) return 'bg-boundary/20 text-boundary border-boundary/50';
  if (ball.extrasType) return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  if (ball.runs === 0) return 'bg-white/5 text-slate-400 border-white/10';
  return 'bg-white/10 text-white border-white/20';
}

function ballBadgeLabel(ball: BallDto): string {
  if (ball.wicket) return 'W';
  if (ball.extrasType === 'wide') return 'WD';
  if (ball.extrasType === 'noball') return `${ball.runs}NB`;
  if (ball.extrasType === 'bye') return `${ball.extras}B`;
  if (ball.extrasType === 'legbye') return `${ball.extras}LB`;
  return String(ball.runs);
}

const SHOT_ZONES = ['Cover', 'Mid-Wicket', 'Long-On', 'Square Leg', 'Fine Leg', 'Straight'];

export function ScoreboardHero({
  match,
  latestBall,
  isAdmin,
  onSimulate,
  onStartMatch,
  onToggleReplay,
  simulating,
}: ScoreboardHeroProps) {
  const battingTeam = match.innings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = match.innings === 1 ? match.teamB : match.teamA;
  const battingSquad = match.innings === 1 ? match.teamASquad : match.teamBSquad;
  const bowlingSquad = match.innings === 1 ? match.teamBSquad : match.teamASquad;

  const [striker, setStriker] = useState(match.striker || battingSquad[0] || 'Batter 1');
  const [nonStriker, setNonStriker] = useState(
    match.nonStriker || battingSquad[1] || 'Batter 2'
  );
  const [bowler, setBowler] = useState(
    match.bowler || bowlingSquad[bowlingSquad.length - 1] || 'Bowler 1'
  );
  const [shotZone, setShotZone] = useState('Cover');
  const [wicketType, setWicketType] = useState('caught');
  const [fielder, setFielder] = useState('');

  useEffect(() => {
    if (match.striker) setStriker(match.striker);
    if (match.nonStriker) setNonStriker(match.nonStriker);
    if (match.bowler) setBowler(match.bowler);
  }, [match.id, match.striker, match.nonStriker, match.bowler]);

  const runsNeeded =
    match.innings === 2 && match.target !== null ? Math.max(0, match.target - match.runs) : null;
  const ballsLeft = Math.max(0, match.maxOvers * 6 - match.legalBalls);

  const slots = Array.from({ length: 6 }, (_, i) => {
    const legalInOver = match.currentOverBalls.filter((b) => b.legalBall);
    return legalInOver[i] || null;
  });

  function scoreOfficial(
    runs: number,
    options: { extrasType?: ExtrasType | null; wicket?: boolean } = {}
  ) {
    void onSimulate({
      runs,
      extrasType: options.extrasType ?? null,
      wicket: Boolean(options.wicket),
      wicketType: options.wicket ? wicketType : null,
      fielder: options.wicket && fielder.trim() ? fielder.trim() : null,
      shotZone: runs > 0 && !options.extrasType ? shotZone : null,
      batter: striker,
      nonStriker,
      bowler,
    });
  }

  return (
    <section
      aria-label="Live Match Scoreboard"
      className="relative overflow-hidden rounded-2xl border border-white/10 bg-stadium/90 p-5 shadow-2xl backdrop-blur"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-400">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 ${
                match.status === 'active'
                  ? 'border-floodlight/30 bg-floodlight/10 text-floodlight'
                  : match.status === 'upcoming'
                  ? 'border-boundary/30 bg-boundary/10 text-boundary'
                  : 'border-white/20 bg-white/10 text-slate-200'
              }`}
            >
              {match.status === 'active' && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-floodlight" />
              )}
              {match.status === 'upcoming'
                ? 'UPCOMING'
                : match.status === 'completed'
                ? 'FINAL'
                : `INN ${match.innings} · ${match.format}`}
            </span>

            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
              {match.source === 'simulated'
                ? 'SIMULATED DEMO'
                : match.source === 'cricsheet'
                ? 'REAL CRICSHEET DATA'
                : match.source === 'cricinfo-rss'
                ? 'LIVE CRICINFO RSS'
                : 'OFFICIAL SCORER'}
            </span>

            {match.eventName && (
              <span className="text-[11px] text-slate-300">{match.eventName}</span>
            )}
            {match.matchDate && (
              <span className="font-mono text-[11px] text-slate-400">{match.matchDate}</span>
            )}

            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <MapPin className="h-3 w-3" /> {match.venue}
            </span>

            <span className="inline-flex items-center gap-1 text-[11px] text-slate-300">
              <Eye className="h-3 w-3 text-floodlight" /> {match.activeViewers} watching
            </span>

            {match.externalUrl && (
              <a
                href={match.externalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-floodlight hover:underline"
              >
                Cricinfo <ExternalLink className="h-3 w-3" />
              </a>
            )}

            {match.source === 'cricsheet' && (
              <button
                type="button"
                disabled={simulating}
                onClick={() => void onToggleReplay(match.replaying ? 'stop' : 'start')}
                className="inline-flex items-center gap-1 rounded-full border border-floodlight/40 bg-floodlight/15 px-2.5 py-0.5 text-[11px] font-semibold text-floodlight hover:bg-floodlight/25 disabled:opacity-50"
              >
                {match.replaying ? (
                  <>
                    <Pause className="h-3 w-3" /> Stop Live Stream
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" /> Stream Real Match Live
                  </>
                )}
              </button>
            )}
          </div>

          <div className="mt-3 flex items-baseline gap-4">
            <p className="font-mono text-4xl font-bold tracking-tight text-white tabular-nums sm:text-5xl">
              {match.runs}/{match.wickets}
            </p>
            <div className="space-y-0.5 text-sm">
              <p className="font-mono text-slate-300 tabular-nums">
                {battingTeam} · Overs <span className="font-semibold text-white">{match.overs}</span>{' '}
                / {match.maxOvers}
              </p>
              <p className="font-mono text-xs text-slate-400 tabular-nums">
                CRR <span className="text-floodlight">{match.runRate}</span>
                {match.requiredRunRate && (
                  <span className="ml-3 text-boundary">RRR {match.requiredRunRate}</span>
                )}
                {match.projectedScore !== null && match.status === 'active' && (
                  <span className="ml-3 text-slate-300">Proj {match.projectedScore}</span>
                )}
                {match.innings1Score && (
                  <span className="ml-3">
                    1st Inn: {match.innings1Score.runs}/{match.innings1Score.wickets} (
                    {match.innings1Score.overs})
                  </span>
                )}
              </p>
            </div>
          </div>

          {runsNeeded !== null && match.status === 'active' && (
            <p className="mt-2 text-xs font-medium text-boundary">
              Target {match.target} · {battingTeam} need {runsNeeded} runs from {ballsLeft} balls
            </p>
          )}
          {match.outcomeText && (
            <p className="mt-2 text-xs font-semibold text-floodlight">
              {match.source === 'cricinfo-rss' ? 'Live Feed:' : 'Result:'} {match.outcomeText}
            </p>
          )}
          {match.source === 'cricinfo-rss' && (
            <p className="mt-1 text-[11px] text-slate-400">
              Polling ESPNcricinfo public RSS every 10s (live team totals). Set{' '}
              <code className="text-slate-300">CRICAPI_KEY</code> in{' '}
              <code className="text-slate-300">backend/.env</code> for external per-ball feeds, or
              select a Cricsheet match to stream real deliveries ball-by-ball.
            </p>
          )}
        </div>

        {/* 6-Ball Over Pulse + Active Crease */}
        <div className="flex flex-col items-start sm:items-end">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Over {match.currentOver} Pulse
          </span>
          <div className="mt-2 flex items-center gap-1.5">
            {slots.map((ball, idx) =>
              ball ? (
                <div
                  key={ball.seq}
                  title={`Seq #${ball.seq}: ${ball.commentary}`}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border font-mono text-xs font-bold tabular-nums transition ${ballBadgeClass(
                    ball
                  )}`}
                >
                  {ballBadgeLabel(ball)}
                </div>
              ) : (
                <div
                  key={`empty-${idx}`}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-dashed border-white/10 bg-white/[0.02] font-mono text-xs text-slate-600"
                >
                  ·
                </div>
              )
            )}
          </div>
          <p className="mt-2 text-xs text-slate-300">
            <span className="font-semibold text-floodlight">{match.striker || striker}*</span>
            <span className="mx-1.5 text-slate-500">&</span>
            <span className="text-slate-200">{match.nonStriker || nonStriker}</span>
            <span className="mx-1.5 text-slate-600">|</span>
            <span className="text-slate-400">Bowler: {match.bowler || bowler}</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Win Prob: <span className="text-white">{match.winProbability.favorite}</span> (
            {Math.max(match.winProbability.teamAProb, match.winProbability.teamBProb)}%)
          </p>
        </div>
      </div>

      {/* Latest Ball Highlight Callout */}
      {latestBall && (latestBall.wicket || latestBall.runs >= 4) && (
        <div
          className={`mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
            latestBall.wicket
              ? 'border-wicket/40 bg-wicket/10 text-red-200'
              : latestBall.runs === 6
              ? 'border-floodlight/40 bg-floodlight/10 text-lime-200'
              : 'border-boundary/40 bg-boundary/10 text-amber-200'
          }`}
        >
          {latestBall.wicket ? (
            <ShieldAlert className="h-4 w-4 shrink-0 text-wicket" />
          ) : (
            <Flame className="h-4 w-4 shrink-0 text-boundary" />
          )}
          <span className="truncate">{latestBall.commentary}</span>
        </div>
      )}

      {/* Official Admin Scorer Desk */}
      {isAdmin && (
        <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-boundary">
              <Zap className="h-3.5 w-3.5" /> Official Scorer Desk ({bowlingTeam} bowling)
            </span>

            {match.status === 'upcoming' && (
              <button
                type="button"
                disabled={simulating}
                onClick={() => void onStartMatch()}
                className="inline-flex items-center gap-1 rounded-lg bg-floodlight px-3 py-1 text-xs font-bold text-obsidian hover:brightness-110"
              >
                <Play className="h-3 w-3" /> Start Match Live
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <select
              aria-label="Striker"
              value={striker}
              onChange={(e) => setStriker(e.target.value)}
              className="rounded-lg border border-white/15 bg-obsidian px-2 py-1.5 text-xs text-white"
            >
              {battingSquad.map((p) => (
                <option key={p} value={p}>
                  Striker: {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Non-Striker"
              value={nonStriker}
              onChange={(e) => setNonStriker(e.target.value)}
              className="rounded-lg border border-white/15 bg-obsidian px-2 py-1.5 text-xs text-white"
            >
              {battingSquad.map((p) => (
                <option key={p} value={p}>
                  Non-Str: {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Bowler"
              value={bowler}
              onChange={(e) => setBowler(e.target.value)}
              className="rounded-lg border border-white/15 bg-obsidian px-2 py-1.5 text-xs text-white"
            >
              {bowlingSquad.map((p) => (
                <option key={p} value={p}>
                  Bowler: {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Shot zone"
              value={shotZone}
              onChange={(e) => setShotZone(e.target.value)}
              className="rounded-lg border border-white/15 bg-obsidian px-2 py-1.5 text-xs text-white"
            >
              {SHOT_ZONES.map((z) => (
                <option key={z} value={z}>
                  Zone: {z}
                </option>
              ))}
            </select>

            <div className="flex gap-1">
              <select
                aria-label="Wicket type"
                value={wicketType}
                onChange={(e) => setWicketType(e.target.value)}
                className="w-1/2 rounded-lg border border-white/15 bg-obsidian px-1.5 py-1.5 text-xs text-white"
              >
                <option value="caught">Caught</option>
                <option value="bowled">Bowled</option>
                <option value="lbw">LBW</option>
                <option value="run out">Run Out</option>
                <option value="stumped">Stumped</option>
              </select>
              <input
                type="text"
                value={fielder}
                onChange={(e) => setFielder(e.target.value)}
                placeholder="Fielder"
                aria-label="Fielder name"
                className="w-1/2 rounded-lg border border-white/15 bg-obsidian px-2 py-1.5 text-xs text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[0, 1, 2, 3, 4, 6].map((r) => (
              <button
                key={r}
                type="button"
                disabled={simulating || match.status === 'completed'}
                onClick={() => scoreOfficial(r)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-bold transition disabled:opacity-40 ${
                  r === 6
                    ? 'border-floodlight/50 bg-floodlight/15 text-floodlight hover:bg-floodlight/25'
                    : r === 4
                    ? 'border-boundary/50 bg-boundary/15 text-boundary hover:bg-boundary/25'
                    : 'border-white/15 bg-white/5 text-white hover:border-white/30'
                }`}
              >
                {r === 0 ? 'Dot (0)' : `+${r}`}
              </button>
            ))}
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => scoreOfficial(0, { extrasType: 'wide' })}
              className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
            >
              Wide
            </button>
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => scoreOfficial(1, { extrasType: 'noball' })}
              className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
            >
              No-Ball+1
            </button>
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => scoreOfficial(1, { extrasType: 'legbye' })}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40"
            >
              LB+1
            </button>
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => scoreOfficial(0, { wicket: true })}
              className="rounded-lg border border-wicket/50 bg-wicket/15 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-wicket/25 disabled:opacity-40"
            >
              OUT (Wicket)
            </button>
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => void onSimulate({ action: 'step' })}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 disabled:opacity-40"
            >
              Auto-Bowl 1
            </button>

            {match.id === 'demo' && (
              <>
                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => void onSimulate({ action: 'start' })}
                  className="inline-flex items-center gap-1 rounded-lg border border-floodlight/30 bg-floodlight/10 px-2.5 py-1 text-xs font-medium text-floodlight hover:bg-floodlight/20"
                >
                  <Play className="h-3 w-3" /> Auto-Loop
                </button>
                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => void onSimulate({ action: 'stop' })}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10"
                >
                  <Pause className="h-3 w-3" /> Pause
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
