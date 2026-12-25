'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Flame,
  Play,
  Radio,
  Square,
  Volume2,
} from 'lucide-react';
import type { BallDto } from '@/lib/api';
import type { BroadcastMode } from '@/lib/commentarySpeech';
import { SpotlightCard } from './SpotlightCard';
import { AudioEqualizer } from './AudioEqualizer';

export interface BroadcastStatusDto {
  active: boolean;
  mode: BroadcastMode;
  cueIndex: number;
  totalCues: number;
  overLabel: string;
  outcomeTag: string;
  speakingLine: string;
  ballSeq: number | null;
}

interface BallFeedProps {
  balls: BallDto[];
  highlights: Array<{ innings: number; highlights: string[] }>;
  loading: boolean;
  broadcastStatus: BroadcastStatusDto | null;
  crowdFx: boolean;
  onToggleCrowdFx: () => void;
  onStartBroadcast: (mode: 'highlights' | 'full', fromSeq?: number) => void;
  onStopBroadcast: () => void;
  onStepBroadcast: (delta: -1 | 1) => void;
  onJumpInnings: (innings: 1 | 2) => void;
  onSelectPlayer: (name: string) => void;
  onSpeakBall: (ball: BallDto) => void;
}

type FeedFilter = 'all' | 'highlights' | 'boundaries' | 'wickets';
type InningsTab = 'both' | 1 | 2;

function outcomeStyles(ball: BallDto): { label: string; cls: string } {
  if (ball.bowler === 'ESPNcricinfo RSS' || ball.bowler === 'CricketData API') {
    return { label: 'LIVE', cls: 'bg-floodlight/20 text-floodlight border border-floodlight/40' };
  }
  if (ball.wicket) return { label: 'W', cls: 'bg-wicket text-white shadow-[0_0_16px_-3px_rgba(239,68,68,0.7)]' };
  if (ball.runs === 6) return { label: '6', cls: 'bg-floodlight text-white' };
  if (ball.runs === 4) return { label: '4', cls: 'bg-boundary text-void shadow-[0_0_14px_-3px_rgba(245,158,11,0.55)]' };
  if (ball.extrasType === 'wide') return { label: 'WD', cls: 'bg-telemetry text-void' };
  if (ball.extrasType === 'noball') return { label: 'NB', cls: 'bg-telemetry text-void' };
  if (ball.extrasType === 'bye') return { label: `${ball.extras}B`, cls: 'bg-telemetry text-void' };
  if (ball.extrasType === 'legbye') return { label: `${ball.extras}LB`, cls: 'bg-telemetry text-void' };
  return { label: String(ball.runs), cls: 'bg-white/[0.08] text-slate-200' };
}

export function BallFeed({
  balls,
  highlights,
  loading,
  broadcastStatus,
  crowdFx,
  onToggleCrowdFx,
  onStartBroadcast,
  onStopBroadcast,
  onStepBroadcast,
  onJumpInnings,
  onSelectPlayer,
  onSpeakBall,
}: BallFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [inningsTab, setInningsTab] = useState<InningsTab>('both');
  const [chronological, setChronological] = useState<boolean>(false);

  const listRef = useRef<HTMLUListElement | null>(null);

  // Auto-scroll gently inside the timeline container to keep the ON AIR ball visible
  useEffect(() => {
    if (!broadcastStatus?.active || !broadcastStatus.ballSeq || !listRef.current) return;
    const container = listRef.current;
    const target = container.querySelector<HTMLElement>(
      `[data-ball-seq="${broadcastStatus.ballSeq}"]`
    );
    if (!target) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targetTop = target.offsetTop - container.offsetTop - container.clientHeight / 3;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [broadcastStatus?.active, broadcastStatus?.ballSeq]);

  const hasSecondInnings = balls.some((b) => b.innings === 2);
  const highlightCount = balls.filter((b) => b.wicket || b.runs === 4 || b.runs === 6).length;

  const sorted = [...balls].sort((a, b) => (chronological ? a.seq - b.seq : b.seq - a.seq));
  const filtered = sorted.filter((b) => {
    if (inningsTab !== 'both' && b.innings !== inningsTab) return false;
    if (filter === 'highlights') return b.wicket || b.runs === 4 || b.runs === 6;
    if (filter === 'boundaries') return b.runs === 4 || b.runs === 6;
    if (filter === 'wickets') return b.wicket;
    return true;
  });

  const progressPct = broadcastStatus?.active
    ? Math.max(4, Math.round(((broadcastStatus.cueIndex + 1) / Math.max(1, broadcastStatus.totalCues)) * 100))
    : 0;

  return (
    <div className="space-y-4">
      {highlights.length > 0 && (
        <SpotlightCard className="border-floodlight/25 p-4">
          <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-floodlight">
            <Flame className="h-3.5 w-3.5" />
            Innings Highlights Summary
          </div>
          {highlights.map((block) => (
            <div key={block.innings} className="mt-2.5 space-y-1.5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Innings {block.innings}
              </p>
              <ul className="space-y-1 text-xs leading-relaxed text-slate-200">
                {block.highlights.map((item, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="font-mono text-floodlight">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </SpotlightCard>
      )}

      {/* Audio commentary controls */}
      {balls.length > 2 && (
        <SpotlightCard className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio
                className={`h-4 w-4 ${
                  broadcastStatus?.active ? 'animate-pulse text-floodlight' : 'text-slate-400'
                }`}
              />
              <span className="font-display text-base font-bold uppercase tracking-wider text-white">
                Commentary Booth
              </span>
              {broadcastStatus?.active && <AudioEqualizer active bars={10} className="ml-1" />}
              <button
                type="button"
                onClick={onToggleCrowdFx}
                title="Toggle live stadium crowd ambience and boundary/wicket roars"
                className={`ml-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                  crowdFx
                    ? 'border-boundary/45 bg-boundary/15 text-boundary'
                    : 'border-white/10 bg-white/[0.04] text-slate-400'
                }`}
              >
                {crowdFx ? 'Crowd FX ON' : 'Crowd Muted'}
              </button>
            </div>

            {broadcastStatus?.active ? (
              <button
                type="button"
                onClick={onStopBroadcast}
                className="inline-flex items-center gap-1 rounded-full bg-wicket px-3 py-1 text-[11px] font-bold text-white shadow-[0_0_16px_-4px_rgba(239,68,68,0.8)] transition hover:brightness-110"
              >
                <Square className="h-3 w-3" /> Stop
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onStartBroadcast('highlights')}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1 text-[11px] font-semibold text-obsidian transition hover:bg-zinc-200"
                >
                  <Flame className="h-3 w-3" />
                  Highlights ({highlightCount})
                </button>
                <button
                  type="button"
                  onClick={() => onStartBroadcast('full')}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold text-white transition hover:border-floodlight/50 hover:text-floodlight"
                >
                  <Play className="h-3 w-3" />
                  Full Match ({balls.length}b)
                </button>
              </div>
            )}
          </div>

          {broadcastStatus?.active ? (
            <div className="mt-3 space-y-2.5 rounded-tile border border-floodlight/35 bg-gradient-to-br from-floodlight/[0.11] via-stadium/90 to-obsidian p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-mono font-bold text-floodlight">
                  ON AIR · {broadcastStatus.overLabel} ({broadcastStatus.outcomeTag})
                </span>
                <span className="font-mono text-slate-300 tabular-nums">
                  {broadcastStatus.cueIndex + 1} / {broadcastStatus.totalCues}
                </span>
              </div>

              <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-floodlight to-telemetry transition-all duration-300 ease-expo"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <p className="text-xs italic leading-relaxed text-slate-100">
                &ldquo;{broadcastStatus.speakingLine}&rdquo;
              </p>

              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onStepBroadcast(-1)}
                    disabled={broadcastStatus.cueIndex <= 0}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-obsidian/80 px-2.5 py-1 text-[11px] text-slate-200 transition hover:border-floodlight/50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3 w-3" /> Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => onStepBroadcast(1)}
                    disabled={broadcastStatus.cueIndex >= broadcastStatus.totalCues - 1}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-obsidian/80 px-2.5 py-1 text-[11px] text-slate-200 transition hover:border-floodlight/50 disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-3 w-3" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onJumpInnings(1)}
                    className="rounded-lg border border-white/10 bg-obsidian/80 px-2.5 py-1 text-[11px] text-slate-200 transition hover:border-floodlight/50"
                  >
                    1st Inn
                  </button>
                  {hasSecondInnings && (
                    <button
                      type="button"
                      onClick={() => onJumpInnings(2)}
                      className="rounded-lg border border-white/10 bg-obsidian/80 px-2.5 py-1 text-[11px] text-slate-200 transition hover:border-floodlight/50"
                    >
                      2nd Inn
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-slate-400">
              High-tempo single-voice broadcast with live stadium crowd roars — choose{' '}
              <span className="font-medium text-slate-200">Highlights</span> for every 4, 6 &amp;
              wicket, or <span className="font-medium text-slate-200">Full Match</span>.
            </p>
          )}
        </SpotlightCard>
      )}

      {/* Ball-by-Ball Timeline Bento */}
      <SpotlightCard className="overflow-hidden p-0">
        <div className="border-b border-white/[0.08] bg-white/[0.02] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-base font-extrabold uppercase tracking-wider text-white">
                Delivery Timeline
              </h2>
              <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-300 tabular-nums">
                {filtered.length}/{balls.length}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setChronological((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300 transition hover:border-floodlight/40 hover:text-white"
            >
              <ArrowDownUp className="h-3 w-3" />
              {chronological ? '0.1 → Finish' : 'Latest First'}
            </button>
          </div>
        </div>

        <div className="p-4">

        {/* Innings + Event Segmented Filters */}
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          {hasSecondInnings && (
            <div className="flex gap-1 rounded-full border border-white/10 bg-obsidian/80 p-0.5">
              {[
                { id: 'both' as const, label: 'Both Inn' },
                { id: 1 as const, label: '1st Inn' },
                { id: 2 as const, label: '2nd Inn' },
              ].map((tab) => (
                <button
                  key={String(tab.id)}
                  type="button"
                  onClick={() => setInningsTab(tab.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    inningsTab === tab.id
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1 rounded-full border border-white/10 bg-obsidian/80 p-0.5">
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'highlights' as const, label: 'Highlights' },
              { id: 'boundaries' as const, label: '4s & 6s' },
              { id: 'wickets' as const, label: 'Wickets' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  filter === chip.id
                    ? 'bg-floodlight text-void'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {loading && balls.length === 0 ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-16 animate-pulse rounded-tile bg-white/5" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <p className="rounded-tile border border-dashed border-white/10 p-6 text-center text-sm text-slate-400">
            No deliveries match this filter yet.
          </p>
        ) : (
          <ul ref={listRef} className="relative max-h-[640px] space-y-2.5 overflow-y-auto pr-1">
            {filtered.map((ball) => {
              const badge = outcomeStyles(ball);
              const isCurrentlySpeaking =
                broadcastStatus?.active && broadcastStatus.ballSeq === ball.seq;
              return (
                <li
                  key={ball.seq}
                  data-ball-seq={ball.seq}
                  className={`group flex items-start gap-3 rounded-xl border border-l-2 p-3 transition duration-200 ease-expo ${
                    isCurrentlySpeaking
                      ? 'border-floodlight border-l-floodlight bg-floodlight/[0.08]'
                      : ball.wicket
                      ? 'border-white/[0.06] border-l-wicket bg-wicket/[0.05] hover:border-wicket/30'
                      : ball.runs === 6
                      ? 'border-white/[0.06] border-l-floodlight bg-floodlight/[0.04] hover:border-floodlight/30'
                      : ball.runs === 4
                      ? 'border-white/[0.06] border-l-boundary bg-boundary/[0.04] hover:border-boundary/30'
                      : 'border-white/[0.06] border-l-white/10 bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]'
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold tabular-nums ${badge.cls}`}
                  >
                    {badge.label}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-300 tabular-nums">
                        Inn {ball.innings} · {ball.over - 1}.{ball.ballInOver}
                        {isCurrentlySpeaking && (
                          <span className="ml-2 rounded-full bg-floodlight px-2 py-0.5 text-[10px] font-bold text-void">
                            ON AIR
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {ball.shotZone && (
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300">
                            {ball.shotZone}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onSpeakBall(ball)}
                          aria-label={`Listen to delivery ${ball.over - 1}.${ball.ballInOver}`}
                          title="Speak this ball"
                          className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-floodlight"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                        {balls.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              onStartBroadcast(
                                filter === 'highlights' ||
                                  filter === 'boundaries' ||
                                  filter === 'wickets'
                                  ? 'highlights'
                                  : 'full',
                                ball.seq
                              )
                            }
                            title="Play continuous commentary from this ball onward"
                            className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-300 transition hover:border-floodlight/50 hover:text-floodlight"
                          >
                            From here
                          </button>
                        )}
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          #{ball.seq}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-sm leading-snug text-slate-100">
                      {ball.commentary || `${ball.bowler} to ${ball.batter}, ${ball.runs} runs`}
                    </p>
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(ball.batter)}
                        className="font-medium text-slate-200 hover:text-floodlight hover:underline"
                      >
                        {ball.batter}
                      </button>{' '}
                      <span className="text-slate-600">·</span> Bowler:{' '}
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(ball.bowler)}
                        className="font-medium text-slate-200 hover:text-floodlight hover:underline"
                      >
                        {ball.bowler}
                      </button>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        </div>
      </SpotlightCard>
    </div>
  );
}
