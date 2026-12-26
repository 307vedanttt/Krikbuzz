'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Flame,
  Headphones,
  MessageSquare,
  Target,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { HawkEye3DWagonWheel } from './HawkEye3DWagonWheel';
import { BrandLogo } from './BrandLogo';
import { formatVenue, getPlayerInitials, getTeamStyle } from '@/lib/teamMeta';

function splitTeams(title = '') {
  const parts = title.split(/\s+vs\s+/i);
  if (parts.length >= 2) {
    return [parts[0].trim(), parts[1].trim()];
  }
  return [title, ''];
}

export function HomeShowcase({
  featuredMatch,
  matches,
  hasDemoSim,
  onEnterView,
  onOpenHighlightsAudio,
  onSelectPlayer,
}) {
  const [previewBalls, setPreviewBalls] = useState([]);
  const [leaders, setLeaders] = useState(null);
  const [shotFilter, setShotFilter] = useState('all');
  const [matchFilter, setMatchFilter] = useState('all');
  const rootRef = useRef(null);

  // Subtle parallax & reading progress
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

      gsap.utils.toArray('[data-home-lift]').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 16, opacity: 0.92 },
          {
            y: 0,
            opacity: 1,
            duration: 0.55,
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
    apiRequest('/api/players/leaders')
      .then((res) => {
        if (alive) setLeaders(res);
      })
      .catch(() => {});

    const previewMatchId = hasDemoSim ? 'demo' : featuredMatch?.id;
    if (previewMatchId) {
      apiRequest(`/api/matches/${previewMatchId}/balls?since=0`)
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

  // Curate real, clean match cards (deprioritize corporate/minor fixtures on the home grid)
  const cleanMatches = useMemo(
    () =>
      matches
        .filter((m) => m.title && !/no match in progress/i.test(m.title))
        .sort((a, b) => {
          const isMinorA = /acme|seven rings|fortune|walton|citizens bank/i.test(a.title) ? 1 : 0;
          const isMinorB = /acme|seven rings|fortune|walton|citizens bank/i.test(b.title) ? 1 : 0;
          return isMinorA - isMinorB;
        }),
    [matches]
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

  const liveCount =
    cleanMatches.filter((m) => m.status === 'active').length + (hasDemoSim ? 1 : 0);

  // Real shot breakdown from previewBalls for the Wagon Wheel side panel
  const shotStats = useMemo(() => {
    const valid = previewBalls.filter(
      (b) => b.bowler !== 'ESPNcricinfo RSS' && b.bowler !== 'CricketData API'
    );
    const total = valid.length;
    const sixes = valid.filter((b) => b.runs === 6).length;
    const fours = valid.filter((b) => b.runs === 4).length;
    const singlesTwos = valid.filter((b) => !b.extrasType && b.runs > 0 && b.runs < 4).length;
    const dots = valid.filter((b) => b.legalBall && b.totalRuns === 0 && !b.wicket).length;
    const bndPct = total > 0 ? Math.round(((fours + sixes) / total) * 100) : 0;
    const dotPct = total > 0 ? Math.round((dots / total) * 100) : 0;

    const zoneMap = new Map();
    for (const b of valid) {
      if (b.shotZone && b.runs > 0) {
        zoneMap.set(b.shotZone, (zoneMap.get(b.shotZone) || 0) + b.runs);
      }
    }
    const topZones = [...zoneMap.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 4);
    const maxZone = Math.max(1, ...(topZones.map((z) => z[1])));

    return { total, sixes, fours, singlesTwos, bndPct, dotPct, topZones, maxZone };
  }, [previewBalls]);

  const topBatters = (leaders?.topRunScorers || []).slice(0, 3);
  const topBowlers = (leaders?.topWicketTakers || []).slice(0, 3);
  const tickerMatches = cleanMatches.slice(0, 8);
  const [fTeamA, fTeamB] = splitTeams(featuredMatch?.title || '');

  return (
    <div ref={rootRef} className="w-full overflow-x-clip bg-[#0E0F12] text-zinc-100">
      {/* Subtle Top Scroll Progress Line */}
      <div
        id="home-scroll-bar"
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-floodlight"
        style={{ transform: 'scaleX(0)' }}
      />

      {/* 0. LIVE MATCHDAY SCORE TICKER STRIP */}
      <div className="w-full border-b border-white/[0.08] bg-[#12141A]">
        <div className="mx-auto flex w-full max-w-[1440px] items-center gap-2 overflow-x-auto px-4 py-2 sm:px-6">
          <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            Scoreboard
          </span>
          {hasDemoSim && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="inline-flex shrink-0 items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 transition hover:border-emerald-400"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              <span>LIVE SIM · CSK vs MI</span>
            </button>
          )}
          {tickerMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onEnterView('centre', m.id)}
              className="inline-flex shrink-0 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.025] px-2.5 py-1 text-xs text-zinc-300 transition hover:border-white/25 hover:text-white"
            >
              <span
                className={`font-mono text-[9.5px] font-bold ${
                  m.status === 'active' ? 'text-emerald-400' : 'text-zinc-500'
                }`}
              >
                {m.status === 'active' ? 'LIVE' : m.status === 'completed' ? 'FINAL' : 'NEXT'}
              </span>
              <span className="max-w-[180px] truncate font-medium">{m.title}</span>
              {m.status !== 'upcoming' && (
                <span className="font-mono text-[11px] font-bold text-white tabular-nums">
                  {m.runs}/{m.wickets}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 1. UNIFIED FULL-BLEED MATCHDAY HERO */}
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
          <div className="absolute inset-0 bg-gradient-to-r from-[#0E0F12]/90 via-[#0E0F12]/52 to-[#0E0F12]/18" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0E0F12] via-[#0E0F12]/30 to-transparent" />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-col justify-between gap-8 px-4 pb-12 pt-16 sm:px-6 lg:flex-row lg:items-end">
          <div className="max-w-[540px]">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 backdrop-blur-sm">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              {liveCount > 0 ? `${liveCount} live match ${liveCount === 1 ? 'feed' : 'feeds'} active` : 'Live & archived cricket'}
            </div>

            <h1 className="mt-4 text-4xl font-extrabold leading-[1.02] tracking-[-0.03em] text-white sm:text-5xl lg:text-[3.75rem]">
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/35 px-4 py-2.5 text-sm font-medium text-zinc-200 backdrop-blur-sm transition hover:border-white/35 hover:text-white"
                >
                  <Headphones className="h-4 w-4" /> Highlights
                </button>
              )}
            </div>
          </div>

          {/* Right Matchday Spotlight Stack */}
          <div className="flex w-full max-w-[390px] flex-col gap-3">
            {featuredMatch && (
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch.id)}
                className="group w-full rounded-xl border border-white/15 bg-[#15171C]/90 p-4 text-left backdrop-blur-md transition hover:border-emerald-400/50"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider">
                  <span
                    className={
                      featuredMatch.status === 'active'
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }
                  >
                    {featuredMatch.status === 'active' ? '● Live' : 'Final'} ·{' '}
                    {featuredMatch.format}
                  </span>
                  <span className="inline-flex items-center gap-1 text-zinc-400 transition group-hover:text-white">
                    Scorecard <ArrowRight className="h-3 w-3" />
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold ${getTeamStyle(fTeamA).cls}`}>
                    {getTeamStyle(fTeamA).code}
                  </span>
                  <p className="truncate text-sm font-semibold text-white">
                    {featuredMatch.title}
                  </p>
                  {fTeamB && (
                    <span className={`ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold ${getTeamStyle(fTeamB).cls}`}>
                      {getTeamStyle(fTeamB).code}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-baseline justify-between gap-3">
                  <p className="font-display text-5xl font-extrabold leading-none tracking-tight text-white tabular-nums">
                    {featuredMatch.runs}/{featuredMatch.wickets}
                  </p>
                  <p className="font-mono text-xs text-zinc-400 tabular-nums">
                    {featuredMatch.overs} ov · CRR {featuredMatch.runRate}
                  </p>
                </div>

                {featuredMatch.outcomeText && (
                  <p className="mt-2.5 truncate border-t border-white/[0.08] pt-2 text-xs text-zinc-300">
                    {featuredMatch.outcomeText}
                  </p>
                )}
              </button>
            )}

            {/* Quick Live Pulse Metrics */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-white/10 bg-[#15171C]/80 px-3 py-2 backdrop-blur-md">
                <p className="font-mono text-[9.5px] uppercase tracking-wider text-zinc-400">
                  Matches
                </p>
                <p className="mt-0.5 font-mono text-base font-bold text-white tabular-nums">
                  {cleanMatches.length}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#15171C]/80 px-3 py-2 backdrop-blur-md">
                <p className="font-mono text-[9.5px] uppercase tracking-wider text-zinc-400">
                  Players
                </p>
                <p className="mt-0.5 font-mono text-base font-bold text-emerald-400 tabular-nums">
                  {leaders?.totalIndexed ?? 607}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#15171C]/80 px-3 py-2 backdrop-blur-md">
                <p className="font-mono text-[9.5px] uppercase tracking-wider text-zinc-400">
                  Live Now
                </p>
                <p className="mt-0.5 font-mono text-base font-bold text-amber-300 tabular-nums">
                  {liveCount}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. REAL MATCHES GRID WITH TEAM CRESTS */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-12 sm:px-6">
        <div data-home-lift className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Match Centre
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Jump into a live match stream or full archived scorecard.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#15171C] p-1">
            {[
              { id: 'all', label: 'All' },
              { id: 'live', label: 'Live' },
              { id: 'final', label: 'Results' },
            ].map((tab) => (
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
          {showDemoCard && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-emerald-500/40 bg-[#15171C] p-4 text-left transition hover:border-emerald-400/75"
            >
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[2px] bg-emerald-400" />
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    Live Sim · T20
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">Every 2.5s</span>
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-[10px] font-bold ${getTeamStyle('Chennai Titans').cls}`}>
                    CSK
                  </span>
                  <p className="text-sm font-semibold text-white group-hover:text-emerald-300">
                    Chennai Titans vs Mumbai Strikers
                  </p>
                  <span className={`ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-[10px] font-bold ${getTeamStyle('Mumbai Strikers').cls}`}>
                    MI
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs text-zinc-400">
                <span>Always-on demo stream</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                  Watch live <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </button>
          )}

          {filteredMatches.map((m) => {
            const [tA, tB] = splitTeams(m.title);
            const styleA = getTeamStyle(tA);
            const styleB = getTeamStyle(tB);
            const isLive = m.status === 'active';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onEnterView('centre', m.id)}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border bg-[#15171C] p-4 text-left transition ${
                  isLive
                    ? 'border-emerald-500/40 hover:border-emerald-400/75'
                    : 'border-white/[0.08] hover:border-white/25'
                }`}
              >
                {isLive && (
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[2px] bg-emerald-400" />
                )}
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider">
                    <span
                      className={
                        isLive
                          ? 'text-emerald-400'
                          : m.status === 'completed'
                          ? 'text-zinc-400'
                          : 'text-sky-400'
                      }
                    >
                      {isLive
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

                  <div className="mt-3 flex items-center gap-2.5">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-[10px] font-bold ${styleA.cls}`}>
                      {styleA.code}
                    </span>
                    <p className="line-clamp-1 text-sm font-semibold text-white group-hover:text-emerald-300">
                      {m.title}
                    </p>
                    {tB && (
                      <span className={`ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-[10px] font-bold ${styleB.cls}`}>
                        {styleB.code}
                      </span>
                    )}
                  </div>

                  {m.status !== 'upcoming' && (
                    <div className="mt-2.5 flex items-baseline justify-between">
                      <p className="font-display text-3xl font-extrabold leading-none tracking-tight text-zinc-100 tabular-nums">
                        {m.runs}/{m.wickets}{' '}
                        <span className="font-mono text-xs font-normal text-zinc-400">
                          ({m.overs} ov)
                        </span>
                      </p>
                      <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                        CRR {m.runRate}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs text-zinc-400">
                  <span className="truncate">
                    {m.outcomeText || (m.venue ? formatVenue(m.venue) : 'View scorecard & squads')}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-white" />
                </div>
              </button>
            );
          })}
        </div>

        {filteredMatches.length === 0 && !showDemoCard && (
          <div className="rounded-xl border border-white/[0.08] bg-[#15171C] p-8 text-center text-sm text-zinc-400">
            No matches found for this filter.
          </div>
        )}
      </section>

      {/* 3. SPLIT WAGON WHEEL + REAL SHOT BREAKDOWN */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6">
        <div
          data-home-lift
          className="grid grid-cols-1 gap-6 rounded-2xl border border-white/[0.08] bg-[#15171C] p-5 sm:p-6 lg:grid-cols-12"
        >
          <div className="lg:col-span-8">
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
                {[
                  { id: 'all', label: 'All' },
                  { id: '6', label: '6s' },
                  { id: '4', label: '4s' },
                  { id: '1-3', label: '1–3s' },
                ].map((f) => (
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

          {/* Right Live Shot Telemetry Panel */}
          <div className="flex flex-col justify-between gap-4 border-t border-white/[0.08] pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                Shot Breakdown
              </p>
              <h3 className="mt-1 text-base font-bold text-white">
                {hasDemoSim ? 'Live Sim · Recent 72 Balls' : featuredMatch?.title || 'Match Shots'}
              </h3>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/[0.08] bg-[#0E0F12] p-3">
                  <p className="font-mono text-[10px] uppercase text-zinc-400">Boundaries</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-sky-400 tabular-nums">
                    {shotStats.bndPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    {shotStats.fours} fours · {shotStats.sixes} sixes
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0E0F12] p-3">
                  <p className="font-mono text-[10px] uppercase text-zinc-400">Dot Balls</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-zinc-200 tabular-nums">
                    {shotStats.dotPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    {shotStats.singlesTwos} rotation hits
                  </p>
                </div>
              </div>

              {shotStats.topZones.length > 0 && (
                <div className="mt-5 space-y-2.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Top Scoring Zones
                  </p>
                  {shotStats.topZones.map(([zone, runs]) => (
                    <div key={zone} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-zinc-200">{zone}</span>
                        <span className="font-mono font-bold text-emerald-400 tabular-nums">
                          {runs} runs
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-emerald-400"
                          style={{
                            width: `${Math.round((runs / shotStats.maxZone) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                onEnterView('analytics', hasDemoSim ? 'demo' : featuredMatch?.id)
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-emerald-400/50 hover:bg-white/[0.08]"
            >
              Open Full Match Analytics <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 4. REAL TOURNAMENT LEADERS (from /api/players/leaders) */}
      {(topBatters.length > 0 || topBowlers.length > 0) && (
        <section className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6">
          <div data-home-lift className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                Tournament Leaders
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Top batters and bowlers across indexed fixtures — click any player for full career logs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterView('players')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:underline"
            >
              All {leaders?.totalIndexed ?? 607} players <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div data-home-lift className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Top Run Scorers */}
            <div className="rounded-xl border border-white/[0.08] bg-[#15171C] p-4">
              <div className="mb-3 flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Flame className="h-4 w-4" /> Top Run Scorers
                </span>
                <span className="font-mono text-[10px] text-zinc-500">RUNS · SR</span>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {topBatters.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlayer(p.name)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-white/[0.03]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-400/35 bg-amber-500/15 font-mono text-[11px] font-bold text-amber-200">
                        {getPlayerInitials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{p.name}</p>
                        <p className="truncate text-[11px] text-zinc-400">
                          {p.teams?.[0] || 'XI'} · {p.matches} mat · HS {p.highScore}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-2xl font-extrabold leading-none text-amber-300 tabular-nums">
                        {p.runs}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-400 tabular-nums">
                        SR {p.strikeRate}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Top Wicket Takers */}
            <div className="rounded-xl border border-white/[0.08] bg-[#15171C] p-4">
              <div className="mb-3 flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                  <Trophy className="h-4 w-4" /> Top Wicket Takers
                </span>
                <span className="font-mono text-[10px] text-zinc-500">WKTS · ECON</span>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {topBowlers.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlayer(p.name)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-white/[0.03]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-500/15 font-mono text-[11px] font-bold text-emerald-200">
                        {getPlayerInitials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{p.name}</p>
                        <p className="truncate text-[11px] text-zinc-400">
                          {p.teams?.[0] || 'XI'} · {p.matches} mat · {p.oversBowled} ov
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-2xl font-extrabold leading-none text-emerald-400 tabular-nums">
                        {p.wickets}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-400 tabular-nums">
                        Econ {p.economy}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 5. DIRECT SHORTCUTS TO EVERY REAL FEATURE */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6">
        <div data-home-lift className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Activity,
              title: 'Ball-by-Ball & Audio',
              desc: 'Follow every delivery live with highlights or full-match audio commentary.',
              action: 'Open feed',
              view: 'centre',
            },
            {
              icon: Target,
              title: 'Over Predictions',
              desc: 'Pick the runs range before an over begins and track the live leaderboard.',
              action: 'Predict now',
              view: 'centre',
            },
            {
              icon: BarChart3,
              title: 'Match Analytics',
              desc: 'Run-rate worm, over-by-over Manhattan chart, and phase splits.',
              action: 'View charts',
              view: 'analytics',
            },
            {
              icon: Users,
              title: 'Fantasy XI & Exchange',
              desc: 'Build a matchday XI and trade live match-winner & over markets.',
              action: 'Open Fantasy XI',
              view: 'fantasy',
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

      {/* 6. FOOTER */}
      <footer className="mt-8 border-t border-white/[0.08] bg-[#0A0B0E]">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-8 px-4 py-10 sm:grid-cols-3 sm:px-6">
          <div>
            <BrandLogo size="sm" />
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
