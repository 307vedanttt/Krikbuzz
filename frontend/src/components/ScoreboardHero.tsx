'use client';

import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  Flame,
  MapPin,
  Pause,
  Play,
  ShieldAlert,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { BallDto, ExtrasType, MatchSummaryDto } from '@/lib/api';
import type { BroadcastMode } from '@/lib/commentarySpeech';
import { SpotlightCard } from './SpotlightCard';
import { AudioEqualizer } from './AudioEqualizer';

interface ScoreboardHeroProps {
  match: MatchSummaryDto;
  recentBalls: BallDto[];
  latestBall: BallDto | null;
  isAdmin: boolean;
  audioEnabled: boolean;
  broadcastMode: BroadcastMode;
  onChangeBroadcastMode: (mode: BroadcastMode) => void;
  isSpeaking?: boolean;
  audioNote?: string | null;
  voices?: Array<{ id: string; label: string }>;
  selectedVoice?: string;
  onSelectVoice?: (name: string) => void;
  onToggleAudio: () => void;
  onSelectPlayer: (name: string) => void;
  onSimulate: (payload: Record<string, unknown>) => Promise<void>;
  onStartMatch: () => Promise<void>;
  onToggleReplay: (action: 'start' | 'stop') => Promise<void>;
  simulating: boolean;
}

function ballBadgeClass(ball: BallDto): string {
  if (ball.wicket) return 'bg-wicket/20 text-red-200 border-wicket/70';
  if (ball.runs === 6) return 'bg-floodlight/20 text-floodlight border-floodlight/70';
  if (ball.runs === 4) return 'bg-boundary/20 text-amber-200 border-boundary/70';
  if (ball.extrasType) return 'bg-telemetry/20 text-telemetry border-telemetry/50';
  if (ball.runs === 0) return 'bg-white/[0.04] text-slate-400 border-white/10';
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

function teamInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

const SHOT_ZONES = ['Cover', 'Mid-Wicket', 'Long-On', 'Square Leg', 'Fine Leg', 'Straight'];

export function ScoreboardHero({
  match,
  recentBalls,
  latestBall,
  isAdmin,
  audioEnabled,
  broadcastMode,
  onChangeBroadcastMode,
  isSpeaking,
  audioNote,
  voices = [],
  selectedVoice = '',
  onSelectVoice,
  onToggleAudio,
  onSelectPlayer,
  onSimulate,
  onStartMatch,
  onToggleReplay,
  simulating,
}: ScoreboardHeroProps) {
  const battingTeam = match.innings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = match.innings === 1 ? match.teamB : match.teamA;
  const battingSquad = match.innings === 1 ? match.teamASquad : match.teamBSquad;
  const bowlingSquad = match.innings === 1 ? match.teamBSquad : match.teamASquad;

  const [striker, setStriker] = useState(match.striker || battingSquad[0] || '');
  const [nonStriker, setNonStriker] = useState(
    match.nonStriker || battingSquad[1] || ''
  );
  const [bowler, setBowler] = useState(
    match.bowler || bowlingSquad[bowlingSquad.length - 1] || ''
  );
  const [shotZone, setShotZone] = useState('Cover');
  const [wicketType, setWicketType] = useState('caught');
  const [fielder, setFielder] = useState('');

  const scoreRef = useRef<HTMLParagraphElement | null>(null);
  const pulseRowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setStriker(match.striker || battingSquad[0] || '');
    setNonStriker(match.nonStriker || battingSquad[1] || '');
    setBowler(match.bowler || bowlingSquad[bowlingSquad.length - 1] || '');
  }, [match.id, match.striker, match.nonStriker, match.bowler, battingSquad, bowlingSquad]);

  // Animate score change on new ball
  useEffect(() => {
    if (typeof window === 'undefined' || !scoreRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        scoreRef.current,
        { y: 12, opacity: 0.45, scale: 0.96 },
        { y: 0, opacity: 1, scale: 1, duration: 0.48, ease: 'expo.out' }
      );
      if (pulseRowRef.current) {
        gsap.fromTo(
          pulseRowRef.current.children,
          { scale: 0.88, opacity: 0.5 },
          { scale: 1, opacity: 1, duration: 0.35, stagger: 0.03, ease: 'back.out(1.6)' }
        );
      }
    });
    return () => ctx.revert();
  }, [match.id, match.runs, match.wickets, match.legalBalls]);

  const runsNeeded =
    match.innings === 2 && match.target !== null ? Math.max(0, match.target - match.runs) : null;
  const ballsLeft = Math.max(0, match.maxOvers * 6 - match.legalBalls);

  const isSummaryFeed = match.source === 'cricinfo-rss' || match.id.startsWith('cricapi-');
  const slots = Array.from({ length: 6 }, (_, i) => {
    const legalInOver = match.currentOverBalls.filter((b) => b.legalBall);
    return legalInOver[i] || null;
  });

  const momentum12 = isSummaryFeed ? [] : recentBalls.slice(-12);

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
    <SpotlightCard
      data-bento-reveal
      aria-label="Live Match Scoreboard"
      className="overflow-hidden p-5 sm:p-6"
    >
      {/* Clean matte scoreboard — no neon ambient blobs */}
      {/* Single concise outcome bar when match has ended */}
      {match.status === 'completed' && (
        <div
          role="status"
          className="relative mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs text-zinc-200"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="font-semibold text-white">
              {match.outcomeText || 'Match ended — final scorecard locked.'}
            </span>
          </div>
          {match.matchDate && (
            <span className="font-mono text-[11px] text-zinc-400">{match.matchDate}</span>
          )}
        </div>
      )}

      {/* Highlight banner for boundaries and wickets */}
      {match.status === 'active' && latestBall && (latestBall.wicket || latestBall.runs >= 4) && (
        <div
          key={`stinger-${latestBall.seq}`}
          className={`stinger-pop relative mb-4 flex items-center justify-between gap-3 overflow-hidden rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-lg ${
            latestBall.wicket
              ? 'border-wicket/65 bg-gradient-to-r from-wicket/25 via-wicket/12 to-transparent text-red-100 shadow-[0_0_28px_-8px_rgba(239,68,68,0.65)]'
              : latestBall.runs === 6
              ? 'border-floodlight/65 bg-gradient-to-r from-floodlight/25 via-floodlight/12 to-transparent text-lime-100 shadow-[0_0_28px_-8px_rgba(180,245,58,0.6)]'
              : 'border-boundary/65 bg-gradient-to-r from-boundary/25 via-boundary/12 to-transparent text-amber-100 shadow-[0_0_28px_-8px_rgba(245,158,11,0.55)]'
          }`}
        >
          <div
            aria-hidden="true"
            className="stinger-sheen pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent"
          />
          <div className="relative flex min-w-0 items-center gap-2.5">
            {latestBall.wicket ? (
              <ShieldAlert className="h-4 w-4 shrink-0 text-wicket" />
            ) : (
              <Flame className="h-4 w-4 shrink-0 text-boundary" />
            )}
            <span
              className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-widest ${
                latestBall.wicket
                  ? 'bg-wicket text-white'
                  : latestBall.runs === 6
                  ? 'bg-floodlight text-void'
                  : 'bg-boundary text-void'
              }`}
            >
              {latestBall.wicket ? 'WICKET!' : latestBall.runs === 6 ? 'MAXIMUM 6!' : 'FOUR!'}
            </span>
            <span className="truncate">{latestBall.commentary}</span>
          </div>
          <span className="relative shrink-0 font-mono text-[10px] opacity-80">
            #{latestBall.seq}
          </span>
        </div>
      )}

      <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
        {/* Score and match metadata */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 overflow-hidden text-[11px] font-medium uppercase tracking-wider text-slate-400 xl:flex-nowrap">
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                match.status === 'active'
                  ? 'border-floodlight/45 bg-floodlight/15 text-floodlight'
                  : match.status === 'upcoming'
                  ? 'border-boundary/45 bg-boundary/15 text-boundary'
                  : 'border-white/15 bg-white/[0.06] text-slate-200'
              }`}
            >
              {match.status === 'active' && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-floodlight" />
              )}
              {match.status === 'upcoming'
                ? 'UPCOMING'
                : match.status === 'completed'
                ? `FINAL · ${match.format}`
                : `INN ${match.innings} · ${match.format}`}
            </span>

            <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
              {match.source === 'simulated'
                ? 'SIMULATED DEMO'
                : match.id.startsWith('cricapi-')
                ? 'CRICAPI'
                : match.source === 'cricsheet'
                ? 'CRICSHEET'
                : match.source === 'cricinfo-rss'
                ? 'ESPNCRICINFO'
                : 'SCORER'}
            </span>

            {match.eventName && (
              <span className="max-w-[240px] truncate text-[11px] font-semibold text-slate-300">
                {match.eventName}
              </span>
            )}

            <span className="inline-flex min-w-0 max-w-[260px] items-center gap-1 text-[11px] text-slate-400">
              <MapPin className="h-3 w-3 shrink-0 text-slate-500" />
              <span className="truncate">{match.venue}</span>
            </span>

            <span
              title={`${match.activeViewers} watching`}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-slate-300 tabular-nums"
            >
              <Eye className="h-3 w-3 text-floodlight" /> {match.activeViewers}{' '}
              <span className="hidden text-zinc-400 xl:inline">watching</span>
            </span>

            {match.externalUrl && (
              <a
                href={match.externalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-[11px] text-floodlight/90 transition hover:text-floodlight hover:underline"
              >
                Source <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {/* Towering Athletic Score Display */}
          <div className="mt-5 flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-4">
              <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-carbon text-lg font-bold tracking-tight text-white">
                {teamInitials(battingTeam)}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] leading-tight text-slate-400">
                  <span className="text-white">{battingTeam}</span>{' '}
                  <span className="text-slate-600">vs</span> {bowlingTeam}
                </p>
                <p
                  ref={scoreRef}
                  className="mt-0.5 font-display text-5xl font-extrabold leading-none tracking-tight text-white tabular-nums drop-shadow-[0_2px_20px_rgba(255,255,255,0.08)] sm:text-6xl"
                >
                  {match.status === 'upcoming' ? 'UPCOMING' : `${match.runs}/${match.wickets}`}
                </p>
              </div>
            </div>

            {match.status !== 'upcoming' ? (
              <div className="grid grid-cols-2 gap-x-5 gap-y-1 border-l border-white/10 pl-5 text-sm sm:grid-cols-1">
                <p className="font-mono text-sm text-slate-200 tabular-nums">
                  OVERS <span className="font-bold text-white">{match.overs}</span>
                  {match.overs !== 'Live' ? (
                    <span className="text-slate-500"> / {match.maxOvers}</span>
                  ) : (
                    ''
                  )}
                </p>
                <p className="font-mono text-xs text-slate-400 tabular-nums">
                  CRR <span className="font-bold text-floodlight">{match.runRate}</span>
                  {match.requiredRunRate && match.status === 'active' && (
                    <span className="ml-3 font-bold text-boundary">RRR {match.requiredRunRate}</span>
                  )}
                  {match.projectedScore !== null &&
                    match.status === 'active' &&
                    match.overs !== 'Live' && (
                      <span className="ml-3 text-telemetry">PROJ {match.projectedScore}</span>
                    )}
                </p>
                {match.innings1Score && (
                  <p className="font-mono text-xs text-slate-300 tabular-nums">
                    1ST INN{' '}
                    <span className="text-white">
                      {match.innings1Score.runs}/{match.innings1Score.wickets}
                    </span>{' '}
                    <span className="text-slate-400">({match.innings1Score.overs})</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="border-l border-white/10 pl-5 text-xs uppercase tracking-wider text-slate-400">
                Toss Pending · Match Not Started
              </div>
            )}
          </div>

          {runsNeeded !== null && match.status === 'active' && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-boundary/30 bg-boundary/10 px-3 py-1 font-mono text-xs font-semibold text-boundary">
              Target {match.target} · {battingTeam} need {runsNeeded} off {ballsLeft} balls
            </p>
          )}
          {match.outcomeText && match.status !== 'completed' && (
            <p className="mt-2.5 text-xs font-semibold text-floodlight">{match.outcomeText}</p>
          )}
          {match.source === 'cricinfo-rss' && (
            <p className="mt-2 text-[11px] text-slate-400">
              Live ESPNcricinfo score summary updating every 10s. Select any Cricsheet match above
              for full ball-by-ball replay &amp; highlights commentary.
            </p>
          )}
        </div>

        {/* Right Controls: Commentary + This Over */}
        <div className="flex flex-col items-start gap-3 lg:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleAudio}
              className={`group inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold tracking-wide transition duration-200 ease-expo ${
                audioEnabled
                  ? 'border-floodlight bg-floodlight text-obsidian'
                  : 'border-white/15 bg-white/[0.05] text-slate-100 hover:border-floodlight/50 hover:bg-white/[0.09]'
              }`}
            >
              {audioEnabled ? (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <AudioEqualizer active={Boolean(isSpeaking)} bars={6} />
                  <span>{isSpeaking ? 'On Air · Stop' : 'Audio ON'}</span>
                </>
              ) : (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-slate-400 group-hover:text-floodlight" />
                  <span>
                    {broadcastMode === 'highlights'
                      ? 'Listen: Highlights'
                      : broadcastMode === 'full'
                      ? 'Listen: Full Match'
                      : 'Audio Commentary'}
                  </span>
                </>
              )}
            </button>

            <select
              id="broadcast-mode-select"
              name="broadcastMode"
              aria-label="Commentary broadcast mode"
              value={broadcastMode}
              onChange={(e) => onChangeBroadcastMode(e.target.value as BroadcastMode)}
              className="cursor-pointer rounded-full border border-white/15 bg-obsidian/90 px-3 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-white/30"
            >
              <option value="highlights">Highlights (4s, 6s &amp; Wickets)</option>
              <option value="full">Full Match (All Overs · Both Inn)</option>
              <option value="live">Live Delivery Only</option>
            </select>

            {voices.length > 0 && onSelectVoice && (
              <select
                id="commentary-voice-select"
                name="commentaryVoice"
                aria-label="Commentary voice"
                value={selectedVoice}
                onChange={(e) => onSelectVoice(e.target.value)}
                className="max-w-[175px] cursor-pointer truncate rounded-full border border-white/15 bg-obsidian/90 px-3 py-1.5 text-[11px] text-slate-200 transition hover:border-white/30"
              >
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            )}

            {match.source === 'cricsheet' && (
              <button
                type="button"
                disabled={simulating}
                onClick={() => void onToggleReplay(match.replaying ? 'stop' : 'start')}
                className="inline-flex items-center gap-1.5 rounded-full border border-floodlight/40 bg-floodlight/10 px-3 py-1.5 text-xs font-semibold text-floodlight transition hover:bg-floodlight/20 disabled:opacity-50"
              >
                {match.replaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Stop Replay
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Replay Balls
                  </>
                )}
              </button>
            )}
          </div>

          {!isSummaryFeed && (
            <div className="flex flex-col items-start lg:items-end">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                This Over · {match.currentOver}
              </span>
              <div ref={pulseRowRef} className="mt-1.5 flex items-center gap-1.5">
                {slots.map((ball, idx) =>
                  ball ? (
                    <div
                      key={ball.seq}
                      title={`#${ball.seq}: ${ball.commentary}`}
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border font-mono text-xs font-bold tabular-nums transition-transform duration-200 hover:-translate-y-0.5 ${ballBadgeClass(
                        ball
                      )}`}
                    >
                      {ballBadgeLabel(ball)}
                    </div>
                  ) : (
                    <div
                      key={`empty-${idx}`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-dashed border-white/10 bg-white/[0.015] font-mono text-xs text-slate-600"
                    >
                      ·
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {match.striker && (
            <p className="text-xs text-slate-300">
              <button
                type="button"
                onClick={() => onSelectPlayer(match.striker!)}
                className="font-semibold text-floodlight hover:underline"
              >
                {match.striker}*
              </button>
              {match.nonStriker && (
                <>
                  <span className="mx-1.5 text-slate-600">&amp;</span>
                  <button
                    type="button"
                    onClick={() => onSelectPlayer(match.nonStriker!)}
                    className="text-slate-200 hover:text-floodlight hover:underline"
                  >
                    {match.nonStriker}
                  </button>
                </>
              )}
              {match.bowler && (
                <>
                  <span className="mx-2 text-slate-700">|</span>
                  <span className="text-slate-400">
                    Bowler:{' '}
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(match.bowler!)}
                      className="font-medium text-slate-200 hover:text-floodlight hover:underline"
                    >
                      {match.bowler}
                    </button>
                  </span>
                </>
              )}
            </p>
          )}

          {momentum12.length > 0 && (
            <div className="flex items-center gap-1">
              <span className="mr-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Momentum
              </span>
              {momentum12.map((b) => (
                <span
                  key={b.seq}
                  title={`#${b.seq}: ${b.totalRuns}r`}
                  className={`h-2.5 w-3 rounded-sm transition-all duration-200 ${
                    b.wicket
                      ? 'bg-wicket shadow-[0_0_8px_rgba(239,68,68,0.8)]'
                      : b.runs === 6
                      ? 'bg-floodlight shadow-[0_0_8px_rgba(180,245,58,0.8)]'
                      : b.runs === 4
                      ? 'bg-boundary shadow-[0_0_8px_rgba(245,158,11,0.7)]'
                      : b.totalRuns > 0
                      ? 'bg-telemetry/75'
                      : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          )}

          {audioNote && <p className="text-[11px] text-amber-300">{audioNote}</p>}
        </div>
      </div>

      {/* Official Admin Scorer Desk */}
      {isAdmin && (
        <div className="relative mt-5 space-y-2.5 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-boundary">
              <Zap className="h-3.5 w-3.5" /> Official Scorer Desk ({bowlingTeam} bowling)
            </span>

            {match.status === 'upcoming' && (
              <button
                type="button"
                disabled={simulating}
                onClick={() => void onStartMatch()}
                className="inline-flex items-center gap-1 rounded-full bg-floodlight px-3.5 py-1 text-xs font-bold text-void transition hover:brightness-110"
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
              className="rounded-xl border border-white/10 bg-obsidian/90 px-2.5 py-1.5 text-xs text-white"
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
              className="rounded-xl border border-white/10 bg-obsidian/90 px-2.5 py-1.5 text-xs text-white"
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
              className="rounded-xl border border-white/10 bg-obsidian/90 px-2.5 py-1.5 text-xs text-white"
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
              className="rounded-xl border border-white/10 bg-obsidian/90 px-2.5 py-1.5 text-xs text-white"
            >
              {SHOT_ZONES.map((z) => (
                <option key={z} value={z}>
                  Zone: {z}
                </option>
              ))}
            </select>

            <div className="flex gap-1.5">
              <select
                aria-label="Wicket type"
                value={wicketType}
                onChange={(e) => setWicketType(e.target.value)}
                className="w-1/2 rounded-xl border border-white/10 bg-obsidian/90 px-2 py-1.5 text-xs text-white"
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
                className="w-1/2 rounded-xl border border-white/10 bg-obsidian/90 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500"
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
                className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-bold transition disabled:opacity-40 ${
                  r === 6
                    ? 'border-floodlight/50 bg-floodlight/15 text-floodlight hover:bg-floodlight/25'
                    : r === 4
                    ? 'border-boundary/50 bg-boundary/15 text-boundary hover:bg-boundary/25'
                    : 'border-white/15 bg-white/[0.04] text-white hover:border-white/30'
                }`}
              >
                {r === 0 ? 'Dot (0)' : `+${r}`}
              </button>
            ))}
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => scoreOfficial(0, { extrasType: 'wide' })}
              className="rounded-xl border border-telemetry/30 bg-telemetry/10 px-2.5 py-1.5 text-xs font-medium text-telemetry hover:bg-telemetry/20 disabled:opacity-40"
            >
              Wide
            </button>
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => scoreOfficial(1, { extrasType: 'noball' })}
              className="rounded-xl border border-telemetry/30 bg-telemetry/10 px-2.5 py-1.5 text-xs font-medium text-telemetry hover:bg-telemetry/20 disabled:opacity-40"
            >
              No-Ball+1
            </button>
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => scoreOfficial(1, { extrasType: 'legbye' })}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40"
            >
              LB+1
            </button>
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => scoreOfficial(0, { wicket: true })}
              className="rounded-xl border border-wicket/50 bg-wicket/15 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-wicket/25 disabled:opacity-40"
            >
              OUT (Wicket)
            </button>
            <button
              type="button"
              disabled={simulating || match.status === 'completed'}
              onClick={() => void onSimulate({ action: 'step' })}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 disabled:opacity-40"
            >
              Auto-Bowl 1
            </button>
          </div>
        </div>
      )}
    </SpotlightCard>
  );
}
