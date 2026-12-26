'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, ArrowUpRight, Headphones } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { HawkEye3DWagonWheel } from './HawkEye3DWagonWheel';
import { LivePitchCanvas } from './LivePitchCanvas';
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
        '#pitch-scroll-line',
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

      gsap.utils.toArray('[data-act-reveal]').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 18, opacity: 0.88 },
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
    let lastSeq = 0;
    const loadBalls = () => {
      if (!previewMatchId) return;
      apiRequest(`/api/matches/${previewMatchId}/balls?since=${lastSeq}`)
        .then((res) => {
          if (alive && Array.isArray(res.balls) && res.balls.length > 0) {
            const newest = res.balls[res.balls.length - 1];
            if (newest?.seq) lastSeq = newest.seq;
            setPreviewBalls((prev) => {
              const seen = new Set(prev.map((b) => b.seq));
              const merged = [...prev, ...res.balls.filter((b) => !seen.has(b.seq))];
              return merged.slice(-72);
            });
          }
        })
        .catch(() => {});
    };

    loadBalls();
    // Lightweight incremental poll only while tab is visible
    const iv = hasDemoSim
      ? setInterval(() => {
          if (!document.hidden) loadBalls();
        }, 4000)
      : null;
    return () => {
      alive = false;
      if (iv) clearInterval(iv);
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

  const liveCount =
    cleanMatches.filter((m) => m.status === 'active').length + (hasDemoSim ? 1 : 0);
  const latestBall = previewBalls.length > 0 ? previewBalls[previewBalls.length - 1] : null;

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
    <div ref={rootRef} className="w-full overflow-x-clip bg-[#09110E] text-[#F4F6F4]">
      {/* Thin emerald scroll reading indicator */}
      <div
        id="pitch-scroll-line"
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-[#10B981]"
        style={{ transform: 'scaleX(0)' }}
      />

      {/* ACT 1 — PART 3: CLEAN BROADCAST HERO (Real Match First, Zero Fake CSK/MI, Zero Blur Lag) */}
      <section className="relative w-full overflow-hidden border-b border-white/[0.08] bg-[#0B172A]">
        <div className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/stadium-hero-real.jpg"
            alt="Packed cricket stadium under night floodlights"
            className="h-full w-full object-cover object-center opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B172A] via-[#0B172A]/82 to-[#0B172A]/35" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B172A] via-transparent to-[#0B172A]/40" />
        </div>

        <div className="relative z-10 mx-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-10 px-5 py-16 sm:px-10 lg:grid-cols-12 lg:py-24">
          {/* Left 7 Cols — Confident, Uncluttered Typography & Clear CTA */}
          <div className="lg:col-span-7">
            <p className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {cleanMatches.length} real matches indexed · Live sync
            </p>

            <h1 className="font-display mt-4 text-[4rem] font-extrabold uppercase leading-[0.9] tracking-[-0.02em] text-white sm:text-[5.5rem] lg:text-[6.4rem]">
              Every ball.
              <br />
              Every over.
            </h1>

            <p className="mt-5 max-w-[460px] text-[15.5px] leading-relaxed text-slate-300">
              Real cricket scores, ball-by-ball archives, interactive 3D shot plots,
              audio commentary, over predictions, and grounded match Q&amp;A.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch?.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                Open Match Centre <ArrowUpRight className="h-4 w-4" />
              </button>

              {featuredMatch && featuredMatch.lastSeq > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenHighlightsAudio(featuredMatch.id)}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-[#0B172A]/70 px-5 py-3 text-sm font-medium text-white transition hover:border-white/45 hover:bg-white/10"
                >
                  <Headphones className="h-4 w-4 text-sky-400" /> Highlights Audio
                </button>
              )}
            </div>

            {hasDemoSim && (
              <p className="mt-5 text-xs text-slate-400">
                Testing live WebSocket streaming?{' '}
                <button
                  type="button"
                  onClick={() => onEnterView('centre', 'demo')}
                  className="font-medium text-slate-200 underline decoration-slate-500 underline-offset-4 transition hover:text-white"
                >
                  Launch backend test simulator (id: demo)
                </button>
              </p>
            )}
          </div>

          {/* Right 5 Cols — Real Featured Match Card + Single-Play Delivery Preview */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            {featuredMatch && (
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch.id)}
                className="group rounded-2xl border border-white/15 bg-[#122038]/95 p-6 text-left transition hover:border-[#2563EB]"
              >
                <div className="flex items-center justify-between font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em]">
                  <span className={featuredMatch.status === 'active' ? 'text-emerald-400' : 'text-amber-400'}>
                    {featuredMatch.status === 'active' ? '● Live' : 'Final Result'} · {featuredMatch.format}
                  </span>
                  <span className="text-slate-400 transition group-hover:text-white">
                    Scorecard ↗
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold text-white"
                    style={{ backgroundColor: getTeamStyle(fTeamA).hex }}
                  >
                    {getTeamStyle(fTeamA).code}
                  </span>
                  <p className="truncate text-base font-bold text-white">
                    {featuredMatch.title}
                  </p>
                  {fTeamB && (
                    <span
                      className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold text-white"
                      style={{ backgroundColor: getTeamStyle(fTeamB).hex }}
                    >
                      {getTeamStyle(fTeamB).code}
                    </span>
                  )}
                </div>

                <div className="mt-5 flex items-baseline justify-between gap-3 border-t border-white/10 pt-4">
                  <p className="font-display text-6xl font-extrabold leading-none text-white tabular-nums">
                    {featuredMatch.runs}/{featuredMatch.wickets}
                  </p>
                  <div className="text-right font-mono">
                    <p className="text-xs font-semibold text-slate-200 tabular-nums">
                      {featuredMatch.overs} overs
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-400 tabular-nums">
                      CRR {featuredMatch.runRate}
                    </p>
                  </div>
                </div>

                {featuredMatch.outcomeText && (
                  <p className="mt-3 truncate text-xs text-slate-300">
                    {featuredMatch.outcomeText}
                  </p>
                )}
              </button>
            )}

            <div className="rounded-2xl border border-white/10 bg-[#122038]/95 p-4">
              <div className="mb-2.5 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                <span>{hasDemoSim ? 'Simulator Ball Path (id: demo)' : 'Latest Delivery Path'}</span>
                <span className="text-sky-400">
                  {latestBall ? `SEQ #${latestBall.seq}` : 'SYNC'}
                </span>
              </div>
              <LivePitchCanvas latestBall={latestBall} />
            </div>
          </div>
        </div>
      </section>

      {/* PART 4 — SECTION 2: MATCHES & RESULTS (Crisp Daylight Paper #F7F8FA) */}
      <section className="w-full border-b border-[#E2E7F0] bg-[#F7F8FA] py-16 text-[#0B172A]">
        <div data-act-reveal className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#CBD5E1]/70 pb-5">
            <div>
              <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#1E40AF]">
                Fixtures &amp; Results
              </p>
              <h2 className="font-display mt-1 text-4xl font-extrabold uppercase leading-none text-[#0B172A] sm:text-5xl">
                Matches
              </h2>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-[#E2E7F0] bg-white p-1">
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
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:text-[#0B172A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {showDemoCard && (
              <button
                type="button"
                onClick={() => onEnterView('centre', 'demo')}
                className="group relative flex h-full flex-col justify-between overflow-hidden rounded-xl border border-[#CBD5E1] bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-[#2563EB]"
              >
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-[#2563EB]" />
                <div>
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#059669]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
                      Simulator · T20
                    </span>
                    <span className="text-slate-500">id: demo</span>
                  </div>
                  <div className="mt-4 flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#0B172A] font-mono text-[10px] font-bold text-white">
                      SIM
                    </span>
                    <p className="line-clamp-1 text-sm font-bold text-[#0B172A] group-hover:text-[#1E40AF]">
                      Live Test Simulator (id: demo)
                    </p>
                  </div>
                  <p className="mt-3 text-xs text-slate-600">
                    Synthetic looping feed for WebSocket &amp; load testing
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#E2E7F0] pt-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1E40AF]">
                  <span>Open simulator</span>
                  <ArrowRight className="h-3.5 w-3.5" />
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
                  className="group relative flex h-full flex-col justify-between overflow-hidden rounded-xl border border-[#E2E7F0] bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-[#2563EB]/60"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[3px]"
                    style={{ backgroundColor: isLive ? '#059669' : styleA.hex }}
                  />
                  <div>
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
                      <span className={isLive ? 'font-bold text-[#059669]' : isUpcoming ? 'font-semibold text-[#1E40AF]' : 'font-semibold text-[#D97706]'}>
                        {isLive ? '● Live' : isUpcoming ? 'Upcoming' : 'Final'} · {m.format}
                      </span>
                      {m.matchDate && <span className="text-slate-500">{m.matchDate}</span>}
                    </div>
                    <div className="mt-4 flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white" style={{ backgroundColor: styleA.hex }}>
                        {styleA.code}
                      </span>
                      <p className="line-clamp-1 text-sm font-bold text-[#0B172A] group-hover:text-[#1E40AF]">
                        {m.title}
                      </p>
                      {tB && (
                        <span className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white" style={{ backgroundColor: styleB.hex }}>
                          {styleB.code}
                        </span>
                      )}
                    </div>
                    {isUpcoming ? (
                      <p className="mt-3 text-xs text-slate-500">Toss &amp; lineups pending</p>
                    ) : (
                      <div className="mt-3 flex items-baseline justify-between">
                        <p className="font-display text-4xl font-extrabold leading-none text-[#0B172A] tabular-nums">
                          {m.runs}/{m.wickets}{' '}
                          {m.overs !== 'Live' && (
                            <span className="font-mono text-[11px] font-normal text-slate-500">
                              ({m.overs} ov)
                            </span>
                          )}
                        </p>
                        {m.runRate && m.runRate !== '—' && m.overs !== 'Live' && (
                          <span className="font-mono text-[11px] font-semibold text-[#059669] tabular-nums">
                            CRR {m.runRate}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#E2E7F0] pt-3 text-xs text-slate-600">
                    <span className="truncate">
                      {isLive && m.overs === 'Live'
                        ? 'Live summary updating'
                        : isUpcoming
                        ? (m.venue ? formatVenue(m.venue) : 'Scheduled fixture')
                        : m.outcomeText || (m.venue ? formatVenue(m.venue) : 'Open scorecard')}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#2563EB]" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* PART 4 — SECTION 3: 3D WAGON WHEEL STAGE (Deep Stadium Navy #0B172A) */}
      <section className="w-full bg-[#0B172A] py-16 text-white">
        <div data-act-reveal className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
          <div className="grid grid-cols-1 gap-6 rounded-2xl border border-white/10 bg-[#122038] p-5 sm:p-7 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-400">
                    Shot Chart
                  </p>
                  <h2 className="font-display mt-1 text-4xl font-extrabold uppercase leading-none text-white">
                    3D Wagon Wheel
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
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
                      className={`rounded-md border px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider transition ${
                        shotFilter === f.id
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-white/15 text-slate-300 hover:border-white/35 hover:text-white'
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

            <div className="flex flex-col justify-between gap-5 border-t border-white/10 pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-4 border-b border-white/10 pb-4">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Boundaries
                    </p>
                    <p className="font-display mt-1 text-4xl font-extrabold text-white tabular-nums">
                      {shotStats.bndPct}%
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {shotStats.fours} fours · {shotStats.sixes} sixes
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Dot Balls
                    </p>
                    <p className="font-display mt-1 text-4xl font-extrabold text-white tabular-nums">
                      {shotStats.dotPct}%
                    </p>
                  </div>
                </div>

                {shotStats.topZones.length > 0 && (
                  <div className="space-y-3">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                      Top Scoring Zones
                    </p>
                    {shotStats.topZones.map(([zone, runs]) => (
                      <div key={zone} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-100">{zone}</span>
                          <span className="font-mono font-semibold text-sky-400 tabular-nums">
                            {runs}r
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-[#2563EB]"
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
                onClick={() => onEnterView('analytics', featuredMatch?.id)}
                className="w-full rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                Open Full Analytics ↗
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* PART 4 — SECTION 4: SEASON LEADERS (Crisp Daylight Paper #F7F8FA) */}
      {(topBatters.length > 0 || topBowlers.length > 0) && (
        <section className="w-full border-t border-[#E2E7F0] bg-[#F7F8FA] py-16 text-[#0B172A]">
          <div data-act-reveal className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#CBD5E1]/70 pb-5">
              <div>
                <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#1E40AF]">
                  Indexed Archive Leaders
                </p>
                <h2 className="font-display mt-1 text-4xl font-extrabold uppercase leading-none text-[#0B172A] sm:text-5xl">
                  Season Leaders
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onEnterView('players')}
                className="text-xs font-semibold text-[#1E40AF] hover:underline"
              >
                Browse all {leaders?.totalIndexed ?? 607} players ↗
              </button>
            </div>

            <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
              {[
                { title: 'Most Runs', meta: 'RUNS · SR', list: topBatters, isBowler: false, accent: 'text-[#D97706]', rule: 'border-[#D97706]' },
                { title: 'Most Wickets', meta: 'WKTS · ECON', list: topBowlers, isBowler: true, accent: 'text-[#059669]', rule: 'border-[#059669]' },
              ].map((board) => (
                <div key={board.title}>
                  <div className={`mb-2 flex items-baseline justify-between border-b-2 ${board.rule} pb-3`}>
                    <h3 className="font-display text-3xl font-extrabold uppercase text-[#0B172A]">
                      {board.title}
                    </h3>
                    <span className={`font-mono text-[10px] font-bold uppercase tracking-wider ${board.accent}`}>
                      {board.meta}
                    </span>
                  </div>
                  <div className="divide-y divide-[#E2E7F0]">
                    {board.list.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => onSelectPlayer(p.name)}
                        className="flex w-full items-center justify-between py-3.5 text-left transition hover:bg-white/90"
                      >
                        <div className="flex items-center gap-3.5">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#CBD5E1] bg-white font-mono text-[10px] font-bold text-[#0B172A]">
                            {getPlayerInitials(p.name)}
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-[#0B172A]">{p.name}</p>
                            <p className="font-mono text-[10px] text-slate-500">
                              {p.teams?.[0] || 'XI'} · {p.matches} mat ·{' '}
                              {board.isBowler ? `${p.oversBowled} ov` : `HS ${p.highScore}`}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-display text-3xl font-extrabold leading-none text-[#0B172A] tabular-nums">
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
          </div>
        </section>
      )}

      {/* SINGLE-ROW CLEAN FOOTER (Deep Stadium Navy #0B172A) */}
      <footer className="border-t border-white/[0.08] bg-[#0B172A] py-8">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-slate-400 sm:px-10">
          <BrandLogo size="sm" tone="dark" />
          <span>Data sources: Cricsheet &amp; ESPNcricinfo</span>
        </div>
      </footer>
    </div>
  );
}
