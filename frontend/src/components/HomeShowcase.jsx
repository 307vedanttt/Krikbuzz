'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUpRight, Headphones } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { HawkEye3DWagonWheel } from './HawkEye3DWagonWheel';
import { HeroCinemaAtmosphere } from './HeroCinemaAtmosphere';
import { BrandLogo } from './BrandLogo';
import { formatVenue, getPlayerInitials, getTeamStyle } from '@/lib/teamMeta';

function splitTeams(title = '') {
  const parts = title.split(/\s+vs\s+/i);
  if (parts.length >= 2) {
    return [parts[0].trim(), parts[1].trim()];
  }
  return [title, ''];
}

function CountUpStat({ target, suffix = '' }) {
  const ref = useRef(null);
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(target);
      return;
    }
    const obj = { val: 0 };
    const anim = gsap.to(obj, {
      val: target,
      duration: 1.15,
      ease: 'power3.out',
      onUpdate: () => setDisplay(Math.round(obj.val)),
      scrollTrigger: {
        trigger: el,
        start: 'top 90%',
        once: true,
      },
    });
    return () => {
      anim.kill();
    };
  }, [target]);

  return (
    <span ref={ref} className="tabular-nums">
      {display}
      {suffix}
    </span>
  );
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
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const rootRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !rootRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '#gold-scroll-progress',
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

      gsap.utils.toArray('[data-luxe-reveal]').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 24, opacity: 0.85 },
          {
            y: 0,
            opacity: 1,
            duration: 0.72,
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

  const ledgerMatches = cleanMatches.slice(0, hasDemoSim ? 5 : 6);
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

  function handleHeroMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setPointer({ x, y });
  }

  return (
    <div ref={rootRef} className="font-editorial-body w-full overflow-x-clip bg-[#08090C] text-[#F5F0E6]">
      {/* Champagne Gold Reading Progress Hairline */}
      <div
        id="gold-scroll-progress"
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-gradient-to-r from-[#8A6D29] via-[#D4AF37] to-[#F3E2A9]"
        style={{ transform: 'scaleX(0)' }}
      />

      {/* 1. CINEMATIC NOCTURNE HERO — Mouse Parallax + Live Animated Gold Floodlight Canvas */}
      <section
        onMouseMove={handleHeroMove}
        onMouseLeave={() => setPointer({ x: 0, y: 0 })}
        className="relative flex min-h-[84vh] w-full flex-col justify-between overflow-hidden bg-[#050608]"
      >
        <div className="absolute inset-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/stadium-hero-real.jpg"
            alt="Floodlit international cricket stadium at night"
            style={{
              transform: `scale(1.06) translate3d(${pointer.x * -18}px, ${pointer.y * -14}px, 0)`,
              transition: 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className="h-full w-full object-cover object-center opacity-70"
          />
          <HeroCinemaAtmosphere />
          <div className="absolute inset-0 bg-gradient-to-r from-[#08090C]/95 via-[#08090C]/58 to-[#08090C]/30" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08090C] via-transparent to-[#08090C]/55" />
        </div>

        {/* Quiet Corner Member-Club Telemetry */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] items-center justify-between px-5 pt-7 font-mono text-[10px] uppercase tracking-[0.26em] text-[#D4AF37]/90 sm:px-10">
          <span className="inline-flex items-center gap-2.5">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#D4AF37]" />
            Krikbuzz Pavilion · Live Broadcast
          </span>
          <span className="hidden text-[#F5F0E6]/70 sm:inline">
            {liveCount > 0 ? `${liveCount} Live · ` : ''}WS Fan-Out 3 ms · {cleanMatches.length} Fixtures
          </span>
        </div>

        {/* Main Hero Lockup */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-between gap-12 px-5 pb-14 pt-14 sm:px-10 lg:flex-row lg:items-end lg:pb-16">
          <div className="max-w-[580px]">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.28em] text-[#D4AF37]">
              Private Members Match Centre
            </p>
            <h1 className="font-editorial mt-3 text-[4.6rem] font-extrabold leading-[0.86] tracking-[-0.015em] text-[#F5F0E6] sm:text-[6.2rem] lg:text-[7.2rem]">
              Every Ball.
              <br />
              Pure Theatre.
            </h1>
            <p className="mt-5 max-w-[440px] text-[15px] leading-[1.65] text-[#C8C3B8]">
              Real-time scorecards updated in milliseconds, seamless catch-up after
              every signal drop, interactive 3D shot plots, and live commentary built
              for people who care about every over.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => onEnterView('centre', hasDemoSim ? 'demo' : featuredMatch?.id)}
                className="inline-flex items-center gap-2 rounded-[2px] bg-[#D4AF37] px-7 py-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#08090C] transition hover:bg-[#E8C86C]"
              >
                Enter Match Centre <ArrowUpRight className="h-3.5 w-3.5" />
              </button>

              {featuredMatch && featuredMatch.lastSeq > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenHighlightsAudio(featuredMatch.id)}
                  className="inline-flex items-center gap-2 rounded-[2px] border border-[#D4AF37]/45 bg-black/30 px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F5F0E6] backdrop-blur-sm transition hover:border-[#D4AF37] hover:bg-[#D4AF37]/10"
                >
                  <Headphones className="h-3.5 w-3.5 text-[#D4AF37]" /> Listen Highlights
                </button>
              )}
            </div>
          </div>

          {/* Sculptural Gold-Framed Featured Match Plate */}
          {featuredMatch && (
            <button
              type="button"
              onClick={() => onEnterView('centre', featuredMatch.id)}
              className="luxury-card group w-full max-w-[380px] rounded-[2px] p-6 text-left backdrop-blur-md"
            >
              <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.22em]">
                <span className={featuredMatch.status === 'active' ? 'text-[#D4AF37]' : 'text-[#C8C3B8]'}>
                  {featuredMatch.status === 'active' ? '● Live Now' : 'Final Result'} · {featuredMatch.format}
                </span>
                <span className="text-[#9CA3AF] transition group-hover:text-[#D4AF37]">
                  Scorecard ↗
                </span>
              </div>

              <div className="gold-hairline my-3.5 h-px w-full" />

              <p className="truncate text-base font-semibold text-[#F5F0E6]">
                {featuredMatch.title}
              </p>

              <div className="mt-3 flex items-baseline justify-between gap-3">
                <p className="font-editorial text-6xl font-extrabold leading-none text-[#F5F0E6] tabular-nums">
                  {featuredMatch.runs}/{featuredMatch.wickets}
                </p>
                <p className="font-mono text-xs text-[#D4AF37] tabular-nums">
                  {featuredMatch.overs} ov · CRR {featuredMatch.runRate}
                </p>
              </div>

              <p className="mt-3 truncate border-t border-white/10 pt-2.5 text-xs italic text-[#9CA3AF]">
                {featuredMatch.outcomeText || `${getTeamStyle(fTeamA).code} vs ${getTeamStyle(fTeamB).code}`}
              </p>
            </button>
          )}
        </div>
      </section>

      <div className="gold-hairline h-px w-full" />

      {/* 2. COUNTING LIVE NUMBERS STRIP */}
      <section className="mx-auto w-full max-w-[1440px] px-5 py-14 sm:px-10">
        <div data-luxe-reveal className="grid grid-cols-2 gap-8 lg:grid-cols-4">
          {[
            { label: 'Fixtures Tracked', val: cleanMatches.length, suffix: '', sub: 'Real & live simulator' },
            { label: 'Ball-by-Ball Archives', val: archiveCount, suffix: '', sub: 'Full two-innings XIs' },
            { label: 'Indexed Players', val: leaders?.totalIndexed ?? 607, suffix: '+', sub: 'Career & form records' },
            { label: '50-Client WS Spread', val: 3, suffix: ' ms', sub: 'Target under 1,000 ms' },
          ].map((kpi, idx) => (
            <div
              key={kpi.label}
              className={idx > 0 ? 'lg:border-l lg:border-[#D4AF37]/20 lg:pl-8' : ''}
            >
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#D4AF37]">
                {kpi.label}
              </p>
              <p className="font-editorial mt-2 text-6xl font-extrabold leading-none text-[#F5F0E6]">
                <CountUpStat target={kpi.val} suffix={kpi.suffix} />
              </p>
              <p className="mt-2 text-xs italic text-[#9CA3AF]">{kpi.sub}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="gold-hairline h-px w-full" />

      {/* 3. CURATED MATCH PAVILION GRID */}
      <section className="mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-10">
        <div data-luxe-reveal className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#D4AF37]">
              Match Pavilion
            </p>
            <h2 className="font-editorial mt-2 text-5xl font-extrabold leading-none text-[#F5F0E6] sm:text-6xl">
              Live &amp; Recent Fixtures
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onEnterView('centre', featuredMatch?.id)}
            className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#D4AF37] transition hover:text-[#F5F0E6]"
          >
            View Full Centre ↗
          </button>
        </div>

        <div data-luxe-reveal className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {hasDemoSim && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="luxury-card flex flex-col justify-between rounded-[2px] p-6 text-left"
            >
              <div>
                <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.22em]">
                  <span className="inline-flex items-center gap-1.5 text-[#D4AF37]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#D4AF37]" />
                    Live Sim · T20
                  </span>
                  <span className="text-[#9CA3AF]">2.5s Loop</span>
                </div>
                <p className="font-editorial mt-4 text-3xl font-extrabold leading-none text-[#F5F0E6]">
                  Chennai Titans vs Mumbai Strikers
                </p>
                <p className="mt-2 font-mono text-[11px] text-[#9CA3AF]">
                  CSK · MI · Always-live WebSocket stream
                </p>
              </div>
              <p className="mt-6 border-t border-white/10 pt-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#D4AF37]">
                Enter Live Match ↗
              </p>
            </button>
          )}

          {ledgerMatches.map((m) => {
            const [tA, tB] = splitTeams(m.title);
            const isLive = m.status === 'active';
            const isUpcoming = m.status === 'upcoming';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onEnterView('centre', m.id)}
                className="luxury-card flex flex-col justify-between rounded-[2px] p-6 text-left"
              >
                <div>
                  <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.22em]">
                    <span className={isLive ? 'text-[#D4AF37]' : 'text-[#9CA3AF]'}>
                      {isLive ? '● Live' : isUpcoming ? 'Upcoming' : 'Final'} · {m.format}
                    </span>
                    <span className="text-[#C8C3B8]">
                      {getTeamStyle(tA).code}{tB ? ` / ${getTeamStyle(tB).code}` : ''}
                    </span>
                  </div>
                  <p className="font-editorial mt-4 line-clamp-1 text-3xl font-extrabold leading-none text-[#F5F0E6]">
                    {m.title}
                  </p>
                  {isUpcoming ? (
                    <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF]">
                      Toss &amp; lineups pending
                    </p>
                  ) : (
                    <div className="mt-3 flex items-baseline gap-3">
                      <span className="font-editorial text-4xl font-extrabold leading-none text-[#F5F0E6] tabular-nums">
                        {m.runs}/{m.wickets}
                      </span>
                      {m.overs !== 'Live' && (
                        <span className="font-mono text-[11px] text-[#D4AF37] tabular-nums">
                          {m.overs} ov · CRR {m.runRate}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <p className="mt-6 truncate border-t border-white/10 pt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-[#9CA3AF]">
                  {m.status === 'active' && m.overs === 'Live'
                    ? 'Live summary feed ↗'
                    : m.outcomeText || (m.venue ? formatVenue(m.venue) : 'Open scorecard ↗')}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <div className="gold-hairline h-px w-full" />

      {/* 4. 3D WAGON WHEEL PRIVATE THEATRE */}
      <section className="mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-10">
        <div data-luxe-reveal className="luxury-card rounded-[2px] p-5 sm:p-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/20 pb-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#D4AF37]">
                Interactive Shot Theatre
              </p>
              <h2 className="font-editorial mt-1 text-4xl font-extrabold leading-none text-[#F5F0E6] sm:text-5xl">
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
                  className={`rounded-[2px] border px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em] transition ${
                    shotFilter === f.id
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#08090C]'
                      : 'border-white/15 text-[#C8C3B8] hover:border-[#D4AF37]/50 hover:text-[#F5F0E6]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-9">
              <HawkEye3DWagonWheel
                balls={previewBalls}
                activeZone={null}
                shotFilter={shotFilter}
                editorial
              />
            </div>

            <div className="flex flex-col justify-between gap-5 lg:col-span-3">
              <div className="space-y-5">
                <div className="border-t border-[#D4AF37]/40 pt-3">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-[#D4AF37]">
                    Boundary Rate
                  </p>
                  <p className="font-editorial mt-1 text-5xl font-extrabold leading-none text-[#F5F0E6] tabular-nums">
                    {shotStats.bndPct}%
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-[#9CA3AF]">
                    {shotStats.fours} fours · {shotStats.sixes} sixes
                  </p>
                </div>

                <div className="border-t border-white/10 pt-3">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                    Dot Pressure
                  </p>
                  <p className="font-editorial mt-1 text-5xl font-extrabold leading-none text-[#F5F0E6] tabular-nums">
                    {shotStats.dotPct}%
                  </p>
                </div>

                {shotStats.topZones.length > 0 && (
                  <div className="space-y-2.5 border-t border-white/10 pt-3">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-[#D4AF37]">
                      Scoring Zones
                    </p>
                    {shotStats.topZones.map(([zone, runs]) => (
                      <div key={zone} className="space-y-1">
                        <div className="flex justify-between font-mono text-[10.5px]">
                          <span className="text-[#F5F0E6]">{zone}</span>
                          <span className="text-[#D4AF37]">{runs}r</span>
                        </div>
                        <div className="h-[2px] w-full bg-white/10">
                          <div
                            className="h-full bg-gradient-to-r from-[#8A6D29] to-[#D4AF37]"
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
                className="w-full rounded-[2px] border border-[#D4AF37] bg-transparent px-4 py-3 font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-[#08090C]"
              >
                Open Analytics ↗
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="gold-hairline h-px w-full" />

      {/* 5. HONOURS BOARD — SEASON LEADERS */}
      {(topBatters.length > 0 || topBowlers.length > 0) && (
        <section className="mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-10">
          <div data-luxe-reveal className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#D4AF37]">
                Honours Board
              </p>
              <h2 className="font-editorial mt-2 text-5xl font-extrabold leading-none text-[#F5F0E6]">
                Season Leaders
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onEnterView('players')}
              className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#D4AF37] hover:text-[#F5F0E6]"
            >
              All {leaders?.totalIndexed ?? 607} Players ↗
            </button>
          </div>

          <div data-luxe-reveal className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            {[
              { title: 'Most Runs', meta: 'RUNS · SR', list: topBatters, isBowler: false },
              { title: 'Most Wickets', meta: 'WKTS · ECON', list: topBowlers, isBowler: true },
            ].map((board) => (
              <div key={board.title} className="luxury-card rounded-[2px] p-6">
                <div className="mb-4 flex items-baseline justify-between border-b border-[#D4AF37]/25 pb-3">
                  <h3 className="font-editorial text-3xl font-extrabold tracking-wide text-[#F5F0E6]">
                    {board.title}
                  </h3>
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#D4AF37]">
                    {board.meta}
                  </span>
                </div>
                <div className="divide-y divide-white/[0.08]">
                  {board.list.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => onSelectPlayer(p.name)}
                      className="flex w-full items-center justify-between py-3.5 text-left transition hover:bg-white/[0.03]"
                    >
                      <div className="flex items-center gap-3.5">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D4AF37]/40 font-mono text-[10px] font-bold text-[#E8C86C]">
                          {getPlayerInitials(p.name)}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[#F5F0E6]">{p.name}</p>
                          <p className="font-mono text-[10px] text-[#9CA3AF]">
                            {p.teams?.[0] || 'XI'} · {p.matches} mat ·{' '}
                            {board.isBowler ? `${p.oversBowled} ov` : `HS ${p.highScore}`}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-editorial text-4xl font-extrabold leading-none text-[#F5F0E6] tabular-nums">
                          {board.isBowler ? p.wickets : p.runs}
                        </p>
                        <p className="font-mono text-[10px] text-[#D4AF37]">
                          {board.isBowler ? `Econ ${p.economy}` : `SR ${p.strikeRate}`}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="gold-hairline h-px w-full" />

      {/* 6. FOOTER */}
      <footer className="w-full bg-[#050608] py-10 text-[#9CA3AF]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 font-mono text-[10.5px] uppercase tracking-[0.18em] sm:px-10">
          <BrandLogo size="sm" tone="dark" />
          <span>Data sources: Cricsheet &amp; ESPNcricinfo</span>
        </div>
      </footer>
    </div>
  );
}
