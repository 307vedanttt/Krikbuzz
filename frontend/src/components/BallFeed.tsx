'use client';

import { Sparkles } from 'lucide-react';
import type { BallDto } from '@/lib/api';

interface BallFeedProps {
  balls: BallDto[];
  highlights: Array<{ innings: number; highlights: string[] }>;
  loading: boolean;
}

function outcomeStyles(ball: BallDto): { label: string; cls: string } {
  if (ball.wicket) return { label: 'W', cls: 'bg-wicket text-white' };
  if (ball.runs === 6) return { label: '6', cls: 'bg-floodlight text-obsidian' };
  if (ball.runs === 4) return { label: '4', cls: 'bg-boundary text-obsidian' };
  if (ball.extrasType === 'wide') return { label: 'WD', cls: 'bg-sky-400 text-obsidian' };
  if (ball.extrasType === 'noball') return { label: 'NB', cls: 'bg-sky-400 text-obsidian' };
  return { label: String(ball.runs), cls: 'bg-white/10 text-slate-200' };
}

export function BallFeed({ balls, highlights, loading }: BallFeedProps) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <div className="space-y-4">
      {highlights.length > 0 && (
        <div className="rounded-2xl border border-floodlight/30 bg-floodlight/[0.06] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-floodlight">
            <Sparkles className="h-4 w-4" />
            AI Innings Highlights
          </div>
          {highlights.map((block) => (
            <div key={block.innings} className="mt-2.5 space-y-1.5">
              <p className="text-xs font-semibold text-slate-300">Innings {block.innings}</p>
              <ul className="space-y-1 text-xs text-slate-200">
                {block.highlights.map((item, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="font-mono text-floodlight">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-white/10 bg-stadium/80 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Ball-by-Ball Commentary
          </h2>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {ordered.length} deliveries
          </span>
        </div>

        {loading && ordered.length === 0 ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-16 animate-pulse rounded-xl bg-white/5" />
            ))}
          </div>
        ) : ordered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-400">
            Waiting for the opening delivery…
          </p>
        ) : (
          <ul className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
            {ordered.slice(0, 40).map((ball) => {
              const badge = outcomeStyles(ball);
              return (
                <li
                  key={ball.seq}
                  className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-white/15"
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums ${badge.cls}`}
                  >
                    {badge.label}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-300 tabular-nums">
                        Inn {ball.innings} · {ball.over - 1}.{ball.ballInOver}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        seq #{ball.seq}
                      </span>
                    </div>
                    <p className="mt-1 text-sm leading-snug text-slate-100">
                      {ball.commentary || `${ball.bowler} to ${ball.batter}, ${ball.runs} runs`}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {ball.batter} · Bowler: {ball.bowler}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
