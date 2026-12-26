'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, ArrowUpRight, Headphones } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { HawkEye3DWagonWheel } from './HawkEye3DWagonWheel';
import { BrandLogo } from './BrandLogo';
import { formatVenue, getPlayerInitials, getTeamStyle } from '@/lib/teamMeta';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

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

  useEffect(() => {
    if (typeof window === 'undefined' || !rootRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '#pitch-progress',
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

      const heroImg = document.querySelector('#pitch-hero-img');
      if (heroImg) {
        gsap.to(heroImg, {
          yPercent: 10,
          scale: 1.05,
          ease: 'none',
          scrollTrigger: {
            trigger: '#pitch-hero',
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        });
      }

      gsap.utils.toArray('[data-reveal]').forEach((el) => {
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
              start: 'top 90%',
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

  const dockMatches = cleanMatches.slice(0, 3);
  const liveCount =
    cleanMatches.filter((m) => m.status === 'active').length + (hasDemoSim ? 1 : 0);
  const archiveCount = cleanMatches.filter((m) => m.source === 'cricsheet').length;

  const shotStats = useMemo(() => {
    const valid = previewBalls.filter(
      (b) => b.bowler !== 'ESPNcricinfo RSS' && b.bowler !== 'CricketData API'
    );
    const total = valid.length;
    const sixes = valid.filter((b) => b.runs === 6).length;
    const fours = valid.filter((b) => b.runs === 4).length;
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
    const maxZone = Math.max(1, ...topZones.map((z) => z[1]));

    return { total, sixes, fours, bndPct, dotPct, topZones, maxZone };
  }, [previewBalls]);

  const topBatters = (leaders?.topRunScorers || []).slice(0, 4);
  const topBowlers = (leaders?.topWicketTakers || []).slice(0, 4);
  const [fTeamA, fTeamB] = splitTeams(featuredMatch?.title || '');

  return (
    <div ref={rootRef} className="w-full overflow-x-clip bg-[#FAF9F6] text-[#0D1F18]">
      {/* Subtle Top Scroll Line */}
      <div
        id="pitch-progress"
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-[#0B6B44]"
        style={{ transform: 'scaleX(0)' }}
      />

      {/* 1. FLOODLIT CRICKET HERO WITH LIVE QUICK-SWITCH DOCK */}
      <section
        id="pitch-hero"
        className="relative flex min-h-[78vh] w-full flex-col justify-between overflow-hidden bg-[#07140F] text-white"
      >
        <div className="absolute inset-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            id="pitch-hero-img"
            src="/images/stadium-hero-real.jpg"
            alt="Packed cricket stadium under floodlights"
            className="h-full w-full object-cover object-center will-change-transform"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#07140F]/92 via-[#07140F]/52 to-[#07140F]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07140F] via-transparent to-[#07140F]/35" />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-between gap-10 px-5 pb-10 pt-16 sm:px-10 lg:flex-row lg:items-end">
          <div className="max-w-[560px]">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-emerald-200 backdrop-blur-sm">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C81E2E]" />
              {liveCount > 0
                ? `${liveCount} live match ${liveCount === 1 ? 'feed' : 'feeds'} running`
                : 'Live & archived match centre'}
            </p>

            <h1 className="font-editorial mt-4 text-[4.2rem] font-extrabold leading-[0.9] tracking-[-0.015em] text-white sm:text-[5.8rem] lg:text-[6.8rem]">
              Cricket,
              <br />
              ball by ball.
            </h1>

            <p className="mt-4 max-w-[440px] text-[15.5px] leading-relaxed text-emerald-50/85">
              Instant scoreboards, gapless catch-up after a dropped connection,
              interactive 3D shot plots, audio commentary, predictions, and fan chat.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterView('centre', hasDemoSim ? 'demo' : featuredMatch?.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#C81E2E] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#A81826]"
              >
                Open Match Centre <ArrowUpRight className="h-4 w-4" />
              </button>

              {featuredMatch && featuredMatch.lastSeq > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenHighlightsAudio(featuredMatch.id)}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-black/25 px-5 py-3 text-sm font-medium text-white backdrop-blur-sm transition hover:border-white/60 hover:bg-white/10"
                >
                  <Headphones className="h-4 w-4" /> Highlights Audio
                </button>
              )}
            </div>
          </div>

          {/* Crisp Featured Score Plate */}
          {featuredMatch && (
            <button
              type="button"
              onClick={() => onEnterView('centre', featuredMatch.id)}
              className="group w-full max-w-[360px] rounded-xl border border-white/20 bg-[#07140F]/80 p-5 text-left backdrop-blur-md transition hover:border-emerald-300/60"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
                <span className={featuredMatch.status === 'active' ? 'text-emerald-300' : 'text-amber-300'}>
                  {featuredMatch.status === 'active' ? 'Live' : 'Final'} · {featuredMatch.format}
                </span>
                <span className="inline-flex items-center gap-1 text-white/70 group-hover:text-white">
                  Scorecard <ArrowRight className="h-3 w-3" />
                </span>
              </div>

              <div className="mt-3 flex items-center gap-2.5">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold text-white"
                  style={{ backgroundColor: getTeamStyle(fTeamA).hex }}
                >
                  {getTeamStyle(fTeamA).code}
                </span>
                <p className="truncate text-sm font-semibold text-white">
                  {featuredMatch.title}
                </p>
              </div>

              <div className="mt-3 flex items-baseline justify-between gap-3">
                <p className="font-display text-5xl font-extrabold leading-none text-white tabular-nums">
                  {featuredMatch.runs}/{featuredMatch.wickets}
                </p>
                <p className="font-mono text-xs text-emerald-200 tabular-nums">
                  {featuredMatch.overs} ov · CRR {featuredMatch.runRate}
                </p>
              </div>

              <p className="mt-3 truncate border-t border-white/10 pt-2.5 text-xs text-white/75">
                {featuredMatch.outcomeText || `${getTeamStyle(fTeamA).code} vs ${getTeamStyle(fTeamB).code}`}
              </p>
            </button>
          )}
        </div>

        {/* Original Live Quick-Switch Match Dock (Above the Fold!) */}
        <div className="relative z-10 w-full border-t border-white/10 bg-[#050F0B]/90 backdrop-blur-md">
          <div className="no-scrollbar mx-auto flex w-full max-w-[1440px] items-stretch divide-x divide-white/10 overflow-x-auto px-5 sm:px-10">
            {hasDemoSim && (
              <button
                type="button"
                onClick={() => onEnterView('centre', 'demo')}
                className="flex min-w-[230px] shrink-0 items-center justify-between gap-4 py-3.5 pr-5 text-left transition hover:bg-white/[0.04]"
              >
                <div>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C81E2E]" />
                    Live Sim · 2.5s
                  </span>
                  <p className="mt-0.5 text-xs font-semibold text-white">CSK vs MI</p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-emerald-300" />
              </button>
            )}
            {dockMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onEnterView('centre', m.id)}
                className="flex min-w-[230px] flex-1 shrink-0 items-center justify-between gap-4 px-5 py-3.5 text-left transition hover:bg-white/[0.04]"
              >
                <div className="min-w-0">
                  <span className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${m.status === 'active' ? 'text-emerald-300' : 'text-white/55'}`}>
                    {m.status === 'active' ? 'Live' : m.status === 'upcoming' ? 'Upcoming' : 'Final'} · {m.format}
                  </span>
                  <p className="mt-0.5 truncate text-xs font-semibold text-white">
                    {m.title}
                  </p>
                </div>
                {m.status !== 'upcoming' && (
                  <span className="font-display text-xl font-extrabold text-white tabular-nums">
                    {m.runs}/{m.wickets}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. CHALK CREAM FIXTURES & RESULTS */}
      <section className="mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-10">
        <div data-reveal className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#0D1F18]/12 pb-5">
          <div>
            <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#0B6B44]">
              Matchday Schedule
            </p>
            <h2 className="font-editorial mt-1 text-4xl font-extrabold leading-none text-[#0D1F18] sm:text-5xl">
              Matches &amp; Results
            </h2>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#0D1F18]/12 bg-white p-1">
            {[
              { id: 'all', label: 'All' },
              { id: 'live', label: 'Live' },
              { id: 'final', label: 'Results' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMatchFilter(tab.id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                  matchFilter === tab.id
                    ? 'bg-[#0B6B44] text-white'
                    : 'text-[#44544D] hover:text-[#0D1F18]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div data-reveal className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {showDemoCard && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[#0B6B44]/30 bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-[#0B6B44]"
            >
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-[#0B6B44]" />
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1.5 text-[#0B6B44]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C81E2E]" />
                    Live Sim · T20
                  </span>
                  <span className="font-mono text-[10px] font-normal text-[#5C6E66]">2.5s / ball</span>
                </div>
                <div className="mt-4 flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white" style={{ backgroundColor: getTeamStyle('Chennai Titans').hex }}>
                    CSK
                  </span>
                  <p className="text-sm font-bold text-[#0D1F18]">Chennai Titans vs Mumbai Strikers</p>
                  <span className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white" style={{ backgroundColor: getTeamStyle('Mumbai Strikers').hex }}>
                    MI
                  </span>
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-[#0D1F18]/10 pt-3 text-xs text-[#44544D]">
                <span>Always-on live match</span>
                <span className="font-semibold text-[#0B6B44]">Watch ↗</span>
              </div>
            </button>
          )}

          {filteredMatches.map((m) => {
            const [tA, tB] = splitTeams(m.title);
            const styleA = getTeamStyle(tA);
            const styleB = getTeamStyle(tB);
            const isLive = m.status === 'active';
            const isUpcoming = m.status === 'upcoming';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onEnterView('centre', m.id)}
                className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[#0D1F18]/12 bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-[#0B6B44]/60"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[3px]"
                  style={{ backgroundColor: isLive ? '#C81E2E' : styleA.hex }}
                />
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider">
                    <span className={isLive ? 'text-[#C81E2E]' : isUpcoming ? 'text-[#0B6B44]' : 'text-[#5C6E66]'}>
                      {isLive ? '● Live' : isUpcoming ? 'Upcoming' : 'Final'} · {m.format}
                    </span>
                    {m.matchDate && (
                      <span className="font-mono text-[10px] font-normal text-[#5C6E66]">{m.matchDate}</span>
                    )}
                  </div>

                  <div className="mt-4 flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white" style={{ backgroundColor: styleA.hex }}>
                      {styleA.code}
                    </span>
                    <p className="line-clamp-1 text-sm font-bold text-[#0D1F18] group-hover:text-[#0B6B44]">
                      {m.title}
                    </p>
                    {tB && (
                      <span className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white" style={{ backgroundColor: styleB.hex }}>
                        {styleB.code}
                      </span>
                    )}
                  </div>

                  {isUpcoming ? (
                    <p className="mt-3.5 text-xs font-medium text-[#5C6E66]">
                      Toss &amp; lineups pending
                    </p>
                  ) : (
                    <div className="mt-3.5 flex items-baseline justify-between">
                      <p className="font-display text-4xl font-extrabold leading-none text-[#0D1F18] tabular-nums">
                        {m.runs}/{m.wickets}{' '}
                        {m.overs !== 'Live' && (
                          <span className="font-mono text-xs font-normal text-[#5C6E66]">({m.overs} ov)</span>
                        )}
                      </p>
                      {m.runRate && m.runRate !== '—' && m.overs !== 'Live' && (
                        <span className="font-mono text-[11px] font-medium text-[#0B6B44] tabular-nums">
                          CRR {m.runRate}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#0D1F18]/10 pt-3 text-xs text-[#44544D]">
                  <span className="truncate">
                    {isLive && m.overs === 'Live'
                      ? 'Live score feed'
                      : isUpcoming
                      ? (m.venue ? formatVenue(m.venue) : 'Scheduled fixture')
                      : m.outcomeText || (m.venue ? formatVenue(m.venue) : 'Open scorecard')}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#5C6E66] transition group-hover:translate-x-0.5 group-hover:text-[#0B6B44]" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. MOWED-TURF OUTFIELD — INTERACTIVE 3D WAGON WHEEL */}
      <section className="turf-stripes w-full py-16 text-white sm:py-20">
        <div data-reveal className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.22em] text-emerald-300">
                Interactive Shot Plot
              </p>
              <h2 className="font-editorial mt-1 text-4xl font-extrabold leading-none text-white sm:text-5xl">
                3D Wagon Wheel
              </h2>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'All Shots' },
                { id: '6', label: 'Sixes' },
                { id: '4', label: 'Fours' },
                { id: '1-3', label: '1–3s' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setShotFilter(f.id)}
                  className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition ${
                    shotFilter === f.id
                      ? 'border-white bg-white text-[#07140F]'
                      : 'border-white/25 text-white hover:border-white/60'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 rounded-2xl border border-white/15 bg-[#07140F]/80 p-5 sm:p-6 lg:grid-cols-12">
            <div className="lg:col-span-9">
              <HawkEye3DWagonWheel
                balls={previewBalls}
                activeZone={null}
                shotFilter={shotFilter}
              />
            </div>

            <div className="flex flex-col justify-between gap-5 lg:col-span-3">
              <div className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                    Boundary Rate
                  </p>
                  <p className="font-display mt-1 text-4xl font-extrabold text-white tabular-nums">
                    {shotStats.bndPct}%
                  </p>
                  <p className="mt-0.5 text-xs text-white/65">
                    {shotStats.fours} fours · {shotStats.sixes} sixes
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-white/65">
                    Dot Pressure
                  </p>
                  <p className="font-display mt-1 text-4xl font-extrabold text-white tabular-nums">
                    {shotStats.dotPct}%
                  </p>
                </div>

                {shotStats.topZones.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                      Top Scoring Zones
                    </p>
                    {shotStats.topZones.map(([zone, runs]) => (
                      <div key={zone} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-white/90">{zone}</span>
                          <span className="font-mono font-bold text-emerald-300">{runs}r</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-emerald-400"
                            style={{ width: `${Math.round((runs / shotStats.maxZone) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onEnterView('analytics', hasDemoSim ? 'demo' : featuredMatch?.id)}
                className="w-full rounded-lg bg-[#C81E2E] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-[#A81826]"
              >
                Open Full Analytics ↗
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. SEASON HONOURS & LIVE STATS */}
      <section className="mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-10">
        <div data-reveal className="grid grid-cols-2 gap-6 border-b border-[#0D1F18]/12 pb-12 lg:grid-cols-4">
          {[
            { label: 'Total Fixtures', val: String(cleanMatches.length) },
            { label: 'Ball-by-Ball Archives', val: String(archiveCount) },
            { label: 'Indexed Players', val: `${leaders?.totalIndexed ?? 607}+` },
            { label: '50-Client WS Spread', val: '3 ms' },
          ].map((kpi) => (
            <div key={kpi.label}>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#0B6B44]">
                {kpi.label}
              </p>
              <p className="font-editorial mt-1.5 text-5xl font-extrabold leading-none text-[#0D1F18] tabular-nums sm:text-6xl">
                {kpi.val}
              </p>
            </div>
          ))}
        </div>

        {(topBatters.length > 0 || topBowlers.length > 0) && (
          <div data-reveal className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-2">
            {[
              { title: 'Most Runs', meta: 'RUNS · SR', list: topBatters, isBowler: false, accent: 'text-[#C81E2E]' },
              { title: 'Most Wickets', meta: 'WKTS · ECON', list: topBowlers, isBowler: true, accent: 'text-[#0B6B44]' },
            ].map((board) => (
              <div key={board.title}>
                <div className="mb-2 flex items-baseline justify-between border-b-2 border-[#0D1F18] pb-2.5">
                  <h3 className="font-editorial text-3xl font-extrabold text-[#0D1F18]">{board.title}</h3>
                  <span className={`font-mono text-[10px] font-bold uppercase tracking-wider ${board.accent}`}>
                    {board.meta}
                  </span>
                </div>
                <div className="divide-y divide-[#0D1F18]/10">
                  {board.list.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => onSelectPlayer(p.name)}
                      className="flex w-full items-center justify-between py-3.5 text-left transition hover:bg-white/80"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#0D1F18]/15 bg-white font-mono text-[10px] font-bold text-[#0D1F18]">
                          {getPlayerInitials(p.name)}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[#0D1F18]">{p.name}</p>
                          <p className="font-mono text-[10px] text-[#5C6E66]">
                            {p.teams?.[0] || 'XI'} · {p.matches} mat ·{' '}
                            {board.isBowler ? `${p.oversBowled} ov` : `HS ${p.highScore}`}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-editorial text-3xl font-extrabold leading-none text-[#0D1F18] tabular-nums">
                          {board.isBowler ? p.wickets : p.runs}
                        </p>
                        <p className={`font-mono text-[10px] font-semibold ${board.accent}`}>
                          {board.isBowler ? `Econ ${p.economy}` : `SR ${p.strikeRate}`}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. FOOTER */}
      <footer className="border-t border-[#0D1F18]/10 bg-white py-8 text-[#44544D]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 font-mono text-[10.5px] uppercase tracking-[0.14em] sm:px-10">
          <BrandLogo size="sm" tone="light" />
          <span>Data sources: Cricsheet &amp; ESPNcricinfo</span>
        </div>
      </footer>
    </div>
  );
}
