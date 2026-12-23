'use client';

import { useState } from 'react';
import { Lock, Trophy } from 'lucide-react';
import type {
  AuthUser,
  Bucket,
  LeaderboardEntry,
  MatchSummaryDto,
  UserPrediction,
} from '@/lib/api';

interface PredictPanelProps {
  match: MatchSummaryDto;
  user: AuthUser | null;
  myPredictions: UserPrediction[];
  leaderboard: LeaderboardEntry[];
  onSubmitPrediction: (innings: number, over: number, bucket: Bucket) => Promise<void>;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: Bucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5', hint: 'Tight over' },
  { value: '6-10', label: '6–10', hint: 'Balanced' },
  { value: '11+', label: '11+', hint: 'Big hitting' },
];

export function PredictPanel({
  match,
  user,
  myPredictions,
  leaderboard,
  onSubmitPrediction,
  onRequireAuth,
}: PredictPanelProps) {
  const targetOver = Math.min(match.maxOvers, match.nextOpenOver);
  const [selectedBucket, setSelectedBucket] = useState<Bucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const alreadyPredicted = myPredictions.find(
    (p) => p.innings === match.innings && p.over === targetOver
  );
  const overLocked = targetOver < match.nextOpenOver || match.status === 'completed';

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
      <div className="rounded-2xl border border-white/10 bg-stadium/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Predict Next Over
          </h3>
          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-xs text-floodlight tabular-nums">
            Inn {match.innings} · Over {targetOver}
          </span>
        </div>

        <p className="mt-1 text-xs text-slate-400">
          Exact bucket = <span className="font-semibold text-floodlight">+10 pts</span> · Adjacent ={' '}
          <span className="font-semibold text-boundary">+3 pts</span>. Locks on first ball.
        </p>

        {alreadyPredicted ? (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-floodlight/30 bg-floodlight/10 px-3.5 py-2.5 text-xs">
            <span className="font-medium text-floodlight">
              Your pick for Over {targetOver}: <strong className="font-mono">{alreadyPredicted.bucket}</strong>
            </span>
            <span className="font-mono text-slate-300">
              {alreadyPredicted.scored ? `${alreadyPredicted.points ?? 0} pts` : 'Pending over end'}
            </span>
          </div>
        ) : overLocked ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-slate-400">
            <Lock className="h-4 w-4" />
            All overs in this innings are underway or completed. Wait for next innings/cycle!
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                type="button"
                disabled={submitting}
                onClick={() => void handleLock(b.value)}
                className={`rounded-xl border p-2.5 text-left transition focus:outline-none focus:ring-2 focus:ring-floodlight ${
                  selectedBucket === b.value && submitting
                    ? 'border-floodlight bg-floodlight/20'
                    : 'border-white/15 bg-white/[0.03] hover:border-floodlight/50 hover:bg-floodlight/10'
                }`}
              >
                <div className="font-mono text-sm font-bold text-white">{b.label}</div>
                <div className="text-[11px] text-slate-400">{b.hint}</div>
              </button>
            ))}
          </div>
        )}

        {feedback && (
          <p
            className={`mt-2.5 text-xs ${
              feedback.type === 'ok' ? 'text-floodlight' : 'text-wicket'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>

      {/* Live Leaderboard */}
      <div className="rounded-2xl border border-white/10 bg-stadium/80 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Trophy className="h-4 w-4 text-boundary" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Live Leaderboard
          </h3>
        </div>

        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-400">
            No scored predictions yet. Lock an over bucket above to enter!
          </p>
        ) : (
          <ul className="space-y-2">
            {leaderboard.slice(0, 8).map((row, idx) => (
              <li
                key={row.userId}
                className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-md font-mono font-bold ${
                      idx === 0
                        ? 'bg-boundary/20 text-boundary'
                        : 'bg-white/5 text-slate-400'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div>
                    <p className="font-medium text-white">{row.name}</p>
                    <p className="text-[11px] text-slate-400">
                      {row.exactHits} exact · {row.predictionsCount} picks
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-floodlight tabular-nums">
                  {row.points} pts
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
