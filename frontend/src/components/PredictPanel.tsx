'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flame,
  History,
  Lock,
  Play,
  Shield,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import type {
  AuthUser,
  Bucket,
  LeaderboardEntry,
  MatchSummaryDto,
  UserPrediction,
} from '@/lib/api';
import { SpotlightCard } from './SpotlightCard';

interface PredictPanelProps {
  match: MatchSummaryDto;
  user: AuthUser | null;
  myPredictions: UserPrediction[];
  leaderboard: LeaderboardEntry[];
  onSubmitPrediction: (innings: number, over: number, bucket: Bucket) => Promise<void>;
  onRequireAuth: () => void;
  onSwitchToDemo?: () => void;
  onStartReplay?: () => Promise<void>;
}

const BUCKETS: Array<{
  value: Bucket;
  label: string;
  title: string;
  hint: string;
  accent: string;
  activeCls: string;
}> = [
  {
    value: '0-5',
    label: '0 – 5',
    title: 'Tight Squeeze',
    hint: 'Dots & wickets pressure',
    accent: 'text-telemetry',
    activeCls: 'border-telemetry/60 bg-telemetry/15 hover:bg-telemetry/25',
  },
  {
    value: '6-10',
    label: '6 – 10',
    title: 'Balanced Tempo',
    hint: 'Singles + 1 boundary',
    accent: 'text-boundary',
    activeCls: 'border-boundary/60 bg-boundary/15 hover:bg-boundary/25',
  },
  {
    value: '11+',
    label: '11+',
    title: 'Power Blitz',
    hint: 'Sixes & boundary barrage',
    accent: 'text-floodlight',
    activeCls: 'border-floodlight/60 bg-floodlight/15 hover:bg-floodlight/25',
  },
];

export function PredictPanel({
  match,
  user,
  myPredictions,
  leaderboard,
  onSubmitPrediction,
  onRequireAuth,
  onSwitchToDemo,
  onStartReplay,
}: PredictPanelProps) {
  const minOpenOver = Math.min(match.maxOvers, match.nextOpenOver);
  const selectableOvers = useMemo(() => {
    if (match.status === 'completed' || match.nextOpenOver > match.maxOvers) return [];
    const list: number[] = [];
    for (let ov = minOpenOver; ov <= Math.min(match.maxOvers, minOpenOver + 2); ov += 1) {
      list.push(ov);
    }
    return list;
  }, [match.maxOvers, match.nextOpenOver, match.status, minOpenOver]);

  const [chosenOver, setChosenOver] = useState<number>(minOpenOver);
  const [selectedBucket, setSelectedBucket] = useState<Bucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setChosenOver(minOpenOver);
  }, [match.id, match.innings, minOpenOver]);

  const targetOver = Math.max(minOpenOver, Math.min(match.maxOvers, chosenOver));

  const alreadyPredicted = myPredictions.find(
    (p) => p.innings === match.innings && p.over === targetOver
  );
  const overLocked =
    match.status === 'completed' ||
    match.nextOpenOver > match.maxOvers ||
    targetOver < match.nextOpenOver;

  // Live current-over telemetry so fans see their prediction playing out ball by ball
  const currentOverLegal = match.currentOverBalls.filter((b) => b.legalBall).length;
  const currentOverRuns = match.currentOverBalls.reduce((s, b) => s + b.totalRuns, 0);
  const currentOverPct = Math.min(100, Math.round((currentOverLegal / 6) * 100));
  const currentOverPred = myPredictions.find(
    (p) => p.innings === match.innings && p.over === match.currentOver
  );

  // Personal streak & hit stats from scored history
  const scoredList = useMemo(
    () => myPredictions.filter((p) => p.scored === 1),
    [myPredictions]
  );
  const totalMyPts = scoredList.reduce((s, p) => s + (p.points || 0), 0);
  const exactHits = scoredList.filter((p) => p.points === 10).length;
  let winStreak = 0;
  for (let i = scoredList.length - 1; i >= 0; i -= 1) {
    if ((scoredList[i].points || 0) > 0) winStreak += 1;
    else break;
  }

  async function handleLock(bucket: Bucket) {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSelectedBucket(bucket);
    setSubmitting(true);
    setFeedback(null);
    try {
      await onSubmitPrediction(match.innings, targetOver, bucket);
      setFeedback({
        type: 'ok',
        text: `Locked "${bucket}" for Innings ${match.innings}, Over ${targetOver}!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save prediction',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Dream11-Style Interactive Prediction Contest */}
      <SpotlightCard className="overflow-hidden p-0">
        <div className="border-b border-white/[0.08] bg-white/[0.02] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-floodlight/15 text-floodlight">
                <Target className="h-3.5 w-3.5" />
              </span>
              <h3 className="font-display text-base font-extrabold uppercase tracking-wider text-white">
                Over Pick&apos;em
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              {winStreak >= 2 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-boundary/50 bg-boundary/20 px-2 py-0.5 font-mono text-[9.5px] font-bold text-boundary">
                  <Flame className="h-3 w-3" /> {winStreak}x
                </span>
              )}
              <span className="rounded-full border border-floodlight/30 bg-floodlight/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-floodlight tabular-nums">
                {totalMyPts} PTS · {exactHits} EXACT
              </span>
            </div>
          </div>

          <p className="mt-1.5 text-[11px] text-slate-400">
            Exact = <span className="font-semibold text-floodlight">+10</span> · Adjacent ={' '}
            <span className="font-semibold text-boundary">+3</span>. Auto-scores at over end.
          </p>
        </div>

        <div className="p-4">

        {/* Live In-Progress Over Tracker */}
        {match.status === 'active' && match.currentOver > 0 && match.overs !== 'Live' && (
          <div className="mt-3 rounded-tile border border-white/10 bg-obsidian/80 p-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-mono font-semibold text-slate-300">
                LIVE OVER {match.currentOver} ({currentOverLegal}/6 balls)
              </span>
              <span className="font-mono font-bold text-floodlight tabular-nums">
                {currentOverRuns} runs so far
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-telemetry via-boundary to-floodlight transition-all duration-300"
                style={{ width: `${Math.max(6, currentOverPct)}%` }}
              />
            </div>
            {currentOverPred && (
              <p className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-amber-200">
                <span>
                  Active Pick: <strong>{currentOverPred.bucket}</strong> runs
                </span>
                <span>{currentOverPred.scored ? `+${currentOverPred.points} pts` : 'Scoring on ball 6…'}</span>
              </p>
            )}
          </div>
        )}

        {/* Upcoming Over Queue Pills */}
        {selectableOvers.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Target Over:
            </span>
            {selectableOvers.map((ov) => {
              const hasPick = myPredictions.some(
                (p) => p.innings === match.innings && p.over === ov
              );
              const isSelected = targetOver === ov;
              return (
                <button
                  key={ov}
                  type="button"
                  onClick={() => setChosenOver(ov)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                    isSelected
                      ? 'border-floodlight bg-floodlight text-void'
                      : hasPick
                      ? 'border-boundary/50 bg-boundary/15 text-boundary'
                      : 'border-white/15 bg-white/[0.04] text-slate-300 hover:border-white/30'
                  }`}
                >
                  Inn {match.innings} · Ov {ov}
                  {hasPick && <CheckCircle2 className="h-3 w-3" />}
                </button>
              );
            })}
          </div>
        )}

        {alreadyPredicted ? (
          <div className="mt-3 flex items-center justify-between rounded-tile border border-floodlight/40 bg-floodlight/[0.12] px-3.5 py-3 text-xs">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-floodlight" />
              <span className="font-semibold text-white">
                Locked Over {targetOver}:{' '}
                <strong className="font-mono text-floodlight">{alreadyPredicted.bucket} runs</strong>
              </span>
            </div>
            <span className="rounded-full bg-obsidian/80 px-2.5 py-0.5 font-mono text-[11px] font-bold text-boundary">
              {alreadyPredicted.scored ? `${alreadyPredicted.points ?? 0} PTS` : 'WAITING RESULT'}
            </span>
          </div>
        ) : overLocked ? (
          <div className="mt-3 space-y-2.5 rounded-tile border border-boundary/30 bg-boundary/[0.07] p-3 text-xs">
            <div className="flex items-center gap-2 text-amber-100">
              <Lock className="h-4 w-4 shrink-0 text-boundary" />
              <span>
                {match.status === 'completed'
                  ? 'This match has ended — start a live stream or open Live Sim (2.5s) to predict upcoming overs!'
                  : 'All overs in this innings are underway or completed.'}
              </span>
            </div>
            {match.status === 'completed' && (
              <div className="flex flex-wrap gap-2">
                {match.source === 'cricsheet' && onStartReplay && (
                  <button
                    type="button"
                    onClick={() => void onStartReplay()}
                    className="inline-flex items-center gap-1 rounded-full bg-floodlight px-3 py-1 text-[11px] font-bold text-void hover:brightness-110"
                  >
                    <Play className="h-3 w-3" /> Replay Balls
                  </button>
                )}
                {onSwitchToDemo && (
                  <button
                    type="button"
                    onClick={onSwitchToDemo}
                    className="inline-flex items-center gap-1 rounded-full border border-boundary/50 bg-boundary/20 px-3 py-1 text-[11px] font-bold text-boundary hover:bg-boundary/30"
                  >
                    <Zap className="h-3 w-3" /> Open Live Sim (2.5s)
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                type="button"
                disabled={submitting}
                onClick={() => void handleLock(b.value)}
                className={`group rounded-tile border p-2.5 text-left transition duration-200 hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-floodlight ${
                  selectedBucket === b.value && submitting
                    ? 'border-floodlight bg-floodlight/25'
                    : b.activeCls
                }`}
              >
                <div className={`font-display text-2xl font-extrabold leading-none ${b.accent}`}>
                  {b.label}
                </div>
                <div className="mt-1 text-[11px] font-bold text-white">{b.title}</div>
                <div className="text-[10px] text-slate-300">{b.hint}</div>
              </button>
            ))}
          </div>
        )}

        {feedback && (
          <p
            className={`mt-2.5 text-xs font-medium ${
              feedback.type === 'ok' ? 'text-floodlight' : 'text-wicket'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {/* Always-Visible My Predictions History */}
        <div className="mt-4 border-t border-white/10 pt-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-mono font-bold uppercase tracking-wider text-slate-300">
              <History className="h-3.5 w-3.5 text-telemetry" />
              My Predictions ({myPredictions.length})
            </span>
            {!user && (
              <button
                type="button"
                onClick={onRequireAuth}
                className="font-semibold text-floodlight hover:underline"
              >
                Sign in to save picks →
              </button>
            )}
          </div>

          {myPredictions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-white/10 p-2.5 text-center text-[11px] text-slate-400">
              {match.status === 'completed' ? (
                'No predictions were locked on this match before it ended.'
              ) : (
                <>
                  No predictions locked on this match yet. Tap <strong>0–5</strong>,{' '}
                  <strong>6–10</strong>, or <strong>11+</strong> above!
                </>
              )}
            </p>
          ) : (
            <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
              {[...myPredictions].reverse().map((p) => {
                const isExact = p.scored === 1 && p.points === 10;
                const isClose = p.scored === 1 && p.points === 3;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                      isExact
                        ? 'border-floodlight/40 bg-floodlight/10'
                        : isClose
                        ? 'border-boundary/40 bg-boundary/10'
                        : p.scored === 1
                        ? 'border-white/10 bg-white/[0.02]'
                        : 'border-telemetry/30 bg-telemetry/10'
                    }`}
                  >
                    <span className="font-mono text-slate-200">
                      Inn {p.innings} · Ov {p.over}:{' '}
                      <strong className="text-white">{p.bucket}</strong>
                    </span>
                    {p.scored === 1 ? (
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          isExact
                            ? 'text-floodlight'
                            : isClose
                            ? 'text-boundary'
                            : 'text-slate-500'
                        }`}
                      >
                        {isExact ? '+10 EXACT' : isClose ? '+3 CLOSE' : '0 PTS'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-telemetry">
                        <Clock className="h-3 w-3" /> PENDING
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </div>
      </SpotlightCard>

      {/* Contest Podium & Live Leaderboard */}
      <SpotlightCard className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.02] px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-boundary/15 text-boundary">
              <Trophy className="h-3.5 w-3.5" />
            </span>
            <h3 className="font-display text-base font-extrabold uppercase tracking-wider text-white">
              Leaderboard
            </h3>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
            {leaderboard.length} Players
          </span>
        </div>

        <div className="p-4">

        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-400">
            No scored predictions yet. Lock an over bucket above to enter!
          </p>
        ) : (
          <ul className="space-y-2">
            {leaderboard.slice(0, 8).map((row, idx) => (
              <li
                key={row.userId}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                  idx === 0
                    ? 'border-boundary/45 bg-boundary/10'
                    : idx === 1
                    ? 'border-slate-300/30 bg-white/[0.04]'
                    : 'border-white/[0.06] bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-md font-mono font-bold ${
                      idx === 0
                        ? 'bg-boundary text-void'
                        : idx === 1
                        ? 'bg-slate-300 text-void'
                        : idx === 2
                        ? 'bg-amber-700 text-white'
                        : 'bg-white/5 text-slate-400'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div>
                    <p className="font-semibold text-white">
                      {row.name}
                      {user?.id === row.userId && (
                        <span className="ml-1.5 rounded bg-floodlight/20 px-1.5 py-0.5 font-mono text-[9px] text-floodlight">
                          YOU
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {row.exactHits} exact · {row.predictionsCount} picks
                    </p>
                  </div>
                </div>
                <span className="font-display text-xl font-bold text-floodlight tabular-nums">
                  {row.points} pts
                </span>
              </li>
            ))}
          </ul>
        )}
        </div>
      </SpotlightCard>
    </div>
  );
}
