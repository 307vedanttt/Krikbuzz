'use client';

import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Headphones,
  MessageSquare,
  Target,
  Users,
  Zap,
} from 'lucide-react';
import {
  apiRequest,
  type BallDto,
  type LiveWorldScore,
  type MatchSummaryDto,
} from '@/lib/api';
import { HawkEye3DWagonWheel } from './HawkEye3DWagonWheel';

type TargetView = 'centre' | 'squads' | 'exchange' | 'fantasy' | 'analytics' | 'players';

interface HomeShowcaseProps {
  featuredMatch: MatchSummaryDto | null;
  matches: MatchSummaryDto[];
  worldScores: LiveWorldScore[];
  hasDemoSim: boolean;
  onEnterView: (view: TargetView, matchId?: string) => void;
  onOpenHighlightsAudio: (matchId: string) => void;
  onSelectPlayer: (name: string) => void;
}

export function HomeShowcase({
  featuredMatch,
  matches,
  hasDemoSim,
  onEnterView,
  onOpenHighlightsAudio,
}: HomeShowcaseProps) {
  const [previewBalls, setPreviewBalls] = useState<BallDto[]>([]);
  const [shotFilter, setShotFilter] = useState<'all' | '6' | '4' | '1-3'>('all');
  const [matchFilter, setMatchFilter] = useState<'all' | 'live' | 'final'>('all');
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Subtle parallax & reading progress — never traps sections at opacity: 0
  useEffect(() => {
    if (typeof window === 'undefined' || !rootRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '#home-scroll-bar',
        { scaleX: 0 },
        {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: rootRef.current,
            start: 'top top',
            end: 'bottom bottom',
            scrub: 0.25,
          },
        }
      );

      const heroImg = document.querySelector('#home-hero-photo');
      if (heroImg) {
        gsap.to(heroImg, {
          yPercent: 12,
          scale: 1.05,
          ease: 'none',
          scrollTrigger: {
            trigger: '#home-hero',
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        });
      }

      gsap.utils.toArray<HTMLElement>('[data-home-lift]').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 18, opacity: 0.9 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            ease: 'expo.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: el,
              start: 'top 92%',
              once: true,
            },
          }
        );
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  useEffect(() => {
    let alive = true;
    const previewMatchId = hasDemoSim ? 'demo' : featuredMatch?.id;
    if (previewMatchId) {
      apiRequest<{ balls: BallDto[] }>(`/api/matches/${previewMatchId}/balls?since=0`)
        .then((res) => {
          if (alive && Array.isArray(res.balls)) {
            setPreviewBalls(res.balls.slice(-72));
          }
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [hasDemoSim, featuredMatch?.id]);

  // Curate real, clean match cards (no junk "No Match in progress.." rows)
  const cleanMatches = matches.filter(
    (m) => m.title && !/no match in progress/i.test(m.title)
  );
  const showDemoCard = hasDemoSim && (matchFilter === 'all' || matchFilter === 'live');
  const maxRealCards = showDemoCard ? 5 : 6;
  const filteredMatches = cleanMatches
    .filter((m) => {
      if (matchFilter === 'live') return m.status === 'active';
      if (matchFilter === 'final') return m.status === 'completed';
      return true;
    })
    .slice(0, maxRealCards);

  const liveCount = cleanMatches.filter((m) => m.status === 'active').length + (hasDemoSim ? 1 : 0);

  return (
    <div ref={rootRef} className="w-full overflow-x-clip bg-[#0E0F12] text-zinc-100">
      {/* Subtle Top Scroll Progress Line */}
      <div
        id="home-scroll-bar"
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-floodlight"
        style={{ transform: 'scaleX(0)' }}
      />

      {/* 1. UNIFIED FULL-BLEED STADIUM HERO (fades seamlessly into #0E0F12) */}
      <section
        id="home-hero"
        className="relative flex min-h-[68vh] w-full flex-col justify-end overflow-hidden bg-[#0A0B0E]"
      >
        <div className="absolute inset-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            id="home-hero-photo"
            src="/images/stadium-hero-real.jpg"
            alt="Cricket stadium under floodlights at night"
            className="h-full w-full object-cover object-center will-change-transform"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0E0F12]/95 via-[#0E0F12]/62 to-[#0E0F12]/25" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0E0F12] via-[#0E0F12]/35 to-transparent" />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-col justify-between gap-8 px-4 pb-12 pt-20 sm:px-6 lg:flex-row lg:items-end">
          <div className="max-w-[520px]">
            <p className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {liveCount > 0 ? `${liveCount} live now` : 'Live & recent cricket'}
            </p>

            <h1 className="mt-3 text-4xl font-extrabold leading-[1.02] tracking-[-0.03em] text-white sm:text-5xl lg:text-[3.75rem]">
              Live cricket,
              <br />
              ball by ball.
            </h1>

            <p className="mt-4 max-w-[440px] text-[15px] leading-relaxed text-zinc-300">
              Real-time scorecards, shot charts, audio commentary, over predictions,
              and fan chat — so you never miss a delivery.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch?.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-[#0E0F12] transition hover:bg-zinc-200"
              >
                Open Match Centre <ArrowUpRight className="h-4 w-4" />
              </button>

              {hasDemoSim && (
                <button
                  type="button"
                  onClick={() => onEnterView('centre', 'demo')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:border-white/40 hover:bg-white/10"
                >
                  <Zap className="h-4 w-4 text-amber-400" /> Live Sim
                </button>
              )}

              {featuredMatch && featuredMatch.lastSeq > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenHighlightsAudio(featuredMatch.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/30 px-4 py-2.5 text-sm font-medium text-zinc-200 backdrop-blur-sm transition hover:border-white/35 hover:text-white"
                >
                  <Headphones className="h-4 w-4" /> Highlights
                </button>
              )}
            </div>
          </div>

          {/* Featured Match Card */}
          {featuredMatch && (
            <button
              type="button"
              onClick={() => onEnterView('centre', featuredMatch.id)}
              className="group w-full max-w-[360px] rounded-xl border border-white/15 bg-[#15171C]/90 p-4 text-left backdrop-blur-md transition hover:border-emerald-400/50"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider">
                <span
                  className={
                    featuredMatch.status === 'active'
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                  }
                >
                  {featuredMatch.status === 'active' ? '● Live' : 'Final'} · {featuredMatch.format}
                </span>
                <span className="inline-flex items-center gap-1 text-zinc-400 transition group-hover:text-white">
                  Scorecard <ArrowRight className="h-3 w-3" />
                </span>
              </div>

              <p className="mt-2.5 truncate text-sm font-semibold text-white">
                {featuredMatch.title}
              </p>

              <div className="mt-2 flex items-baseline justify-between gap-3">
                <p className="text-3xl font-extrabold tracking-tight text-white tabular-nums">
                  {featuredMatch.runs}/{featuredMatch.wickets}
                </p>
                <p className="font-mono text-xs text-zinc-400 tabular-nums">
                  {featuredMatch.overs} ov · CRR {featuredMatch.runRate}
                </p>
              </div>

              {featuredMatch.outcomeText && (
                <p className="mt-2 truncate border-t border-white/[0.08] pt-2 text-xs text-zinc-300">
                  {featuredMatch.outcomeText}
                </p>
              )}
            </button>
          )}
        </div>
      </section>

      {/* 2. REAL MATCHES GRID (Immediate value — no empty marketing filler!) */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-12 sm:px-6">
        <div data-home-lift className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Matches
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Jump straight into a live stream or full archived scorecard.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#15171C] p-1">
            {([
              { id: 'all', label: 'All' },
              { id: 'live', label: 'Live' },
              { id: 'final', label: 'Results' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMatchFilter(tab.id)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  matchFilter === tab.id
                    ? 'bg-white/10 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div data-home-lift className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {hasDemoSim && (matchFilter === 'all' || matchFilter === 'live') && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="group flex flex-col justify-between rounded-xl border border-emerald-500/35 bg-[#15171C] p-4 text-left transition hover:border-emerald-400/70"
            >
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    Live Simulator · Blitz
                  </span>
                  <span className="text-zinc-500">Every 2.5s</span>
                </div>
                <p className="mt-2.5 text-sm font-semibold text-white group-hover:text-emerald-300">
                  Chennai Titans vs Mumbai Strikers
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs text-zinc-400">
                <span>Always-on demo match</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                  Watch <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </button>
          )}

          {filteredMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onEnterView('centre', m.id)}
              className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#15171C] p-4 text-left transition hover:border-white/25"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider">
                  <span
                    className={
                      m.status === 'active'
                        ? 'text-emerald-400'
                        : m.status === 'completed'
                        ? 'text-zinc-400'
                        : 'text-sky-400'
                    }
                  >
                    {m.status === 'active'
                      ? '● Live'
                      : m.status === 'completed'
                      ? 'Final'
                      : 'Upcoming'}{' '}
                    · {m.format}
                  </span>
                  {m.matchDate && (
                    <span className="font-mono text-[10px] font-normal text-zinc-500">
                      {m.matchDate}
                    </span>
                  )}
                </div>

                <p className="mt-2.5 line-clamp-1 text-sm font-semibold text-white group-hover:text-emerald-300">
                  {m.title}
                </p>

                {m.status !== 'upcoming' && (
                  <p className="mt-1.5 font-mono text-lg font-bold text-zinc-100 tabular-nums">
                    {m.runs}/{m.wickets}{' '}
                    <span className="text-xs font-normal text-zinc-400">({m.overs} ov)</span>
                  </p>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs text-zinc-400">
                <span className="truncate">
                  {m.outcomeText || (m.venue ? m.venue : 'View match details')}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-white" />
              </div>
            </button>
          ))}
        </div>

        {filteredMatches.length === 0 && !hasDemoSim && (
          <div className="rounded-xl border border-white/[0.08] bg-[#15171C] p-8 text-center text-sm text-zinc-400">
            No matches found for this filter.
          </div>
        )}
      </section>

      {/* 3. INTERACTIVE WAGON WHEEL PREVIEW (same surface language as Match Centre) */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6">
        <div
          data-home-lift
          className="rounded-2xl border border-white/[0.08] bg-[#15171C] p-5 sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                Wagon Wheel
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Drag to orbit the field and filter by scoring outcome.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'all', label: 'All' },
                { id: '6', label: '6s' },
                { id: '4', label: '4s' },
                { id: '1-3', label: '1–3s' },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setShotFilter(f.id)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    shotFilter === f.id
                      ? 'border-white/25 bg-white text-[#0E0F12]'
                      : 'border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <HawkEye3DWagonWheel
            balls={previewBalls}
            activeZone={null}
            shotFilter={shotFilter}
          />
        </div>
      </section>

      {/* 4. DIRECT SHORTCUTS TO EVERY REAL FEATURE */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-10 sm:px-6">
        <div data-home-lift className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Activity,
              title: 'Ball-by-Ball & Audio',
              desc: 'Follow every delivery live with highlights or full-match audio commentary.',
              action: 'Open feed',
              view: 'centre' as TargetView,
            },
            {
              icon: Target,
              title: 'Over Predictions',
              desc: 'Pick the runs range before an over begins and track the live leaderboard.',
              action: 'Predict now',
              view: 'centre' as TargetView,
            },
            {
              icon: BarChart3,
              title: 'Match Analytics',
              desc: 'Run-rate worm, over-by-over Manhattan chart, and phase splits.',
              action: 'View charts',
              view: 'analytics' as TargetView,
            },
            {
              icon: Users,
              title: 'Squads & Players',
              desc: 'Browse playing XIs and career batting and bowling records.',
              action: 'Browse players',
              view: 'players' as TargetView,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onEnterView(item.view, featuredMatch?.id)}
                className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#15171C] p-5 text-left transition hover:border-white/25"
              >
                <div>
                  <Icon className="h-4 w-4 text-emerald-400" />
                  <h3 className="mt-3 text-sm font-semibold text-white">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{item.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-zinc-300 transition group-hover:text-white">
                  {item.action} <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. REAL APP FOOTER */}
      <footer className="mt-8 border-t border-white/[0.08] bg-[#0A0B0E]">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-8 px-4 py-10 sm:grid-cols-3 sm:px-6">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded bg-white text-[10px] font-extrabold text-[#0E0F12]">
                KB
              </div>
              <span className="text-sm font-bold tracking-wide text-white">Krikbuzz Live</span>
              <span className="text-xs font-bold text-red-400">क्रिकबज़</span>
            </div>
            <p className="mt-2.5 max-w-xs text-xs leading-relaxed text-zinc-500">
              Live cricket scores, scorecards, shot charts, predictions, and fan chat.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold text-zinc-300">Sections</p>
            <div className="mt-2.5 grid grid-cols-2 gap-y-2 text-xs text-zinc-400">
              <button type="button" onClick={() => onEnterView('centre', featuredMatch?.id)} className="text-left hover:text-white">
                Match Centre
              </button>
              <button type="button" onClick={() => onEnterView('squads', featuredMatch?.id)} className="text-left hover:text-white">
                Squads
              </button>
              <button type="button" onClick={() => onEnterView('analytics', featuredMatch?.id)} className="text-left hover:text-white">
                Analytics
              </button>
              <button type="button" onClick={() => onEnterView('players')} className="text-left hover:text-white">
                Players
              </button>
              <button type="button" onClick={() => onEnterView('fantasy', featuredMatch?.id)} className="text-left hover:text-white">
                Fantasy XI
              </button>
              <button type="button" onClick={() => onEnterView('exchange', featuredMatch?.id)} className="text-left hover:text-white">
                Exchange
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-zinc-300">Data Sources</p>
            <p className="mt-2.5 text-xs leading-relaxed text-zinc-500">
              Ball-by-ball archives from Cricsheet, live score summaries via ESPNcricinfo,
              and optional cached CricAPI fixtures.
            </p>
            <div className="mt-3 flex items-center gap-2 text-xs text-zinc-400">
              <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
              <span>Finished matches stay read-only.</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
