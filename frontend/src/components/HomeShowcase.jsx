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
          scale: 1.06,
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
          { y: 18, opacity: 0.92 },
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
    const maxZone = Math.max(1, ...topZones.map((z) => z[1]));

    return { total, sixes, fours, singlesTwos, bndPct, dotPct, topZones, maxZone };
  }, [previewBalls]);

  const topBatters = (leaders?.topRunScorers || []).slice(0, 3);
  const topBowlers = (leaders?.topWicketTakers || []).slice(0, 3);
  const tickerMatches = cleanMatches.slice(0, 8);
  const [fTeamA, fTeamB] = splitTeams(featuredMatch?.title || '');
  const fStyleA = getTeamStyle(fTeamA);
  const fStyleB = getTeamStyle(fTeamB);

  return (
    <div ref={rootRef} className="w-full overflow-x-clip bg-[#060A16] text-slate-50">
      {/* Broadcast Crimson-Gold Reading Progress Bar */}
      <div
        id="home-scroll-bar"
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-gradient-to-r from-[#E11D48] via-[#F59E0B] to-[#38BDF8]"
        style={{ transform: 'scaleX(0)' }}
      />

      {/* 0. LIVE BROADCAST SCORE TICKER */}
      <div className="w-full border-b border-slate-700/40 bg-[#090F22]">
        <div className="no-scrollbar mx-auto flex w-full max-w-[1440px] items-center gap-2 overflow-x-auto px-4 py-2 sm:px-6">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded bg-[#E11D48] px-2 py-0.5 font-display text-xs font-extrabold uppercase italic tracking-wider text-white">
            Live Desk
          </span>
          {hasDemoSim && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="inline-flex shrink-0 items-center gap-2 rounded-md border border-amber-400/45 bg-gradient-to-r from-yellow-500/15 to-sky-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 transition hover:border-amber-300"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              <span>CSK vs MI · SIM</span>
            </button>
          )}
          {tickerMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onEnterView('centre', m.id)}
              className="inline-flex shrink-0 items-center gap-2 rounded-md border border-slate-700/50 bg-[#0D1429] px-2.5 py-1 text-xs text-slate-200 transition hover:border-sky-400/50 hover:text-white"
            >
              <span
                className={`font-mono text-[9.5px] font-bold ${
                  m.status === 'active' ? 'text-emerald-400' : 'text-amber-300/80'
                }`}
              >
                {m.status === 'active' ? 'LIVE' : m.status === 'completed' ? 'FINAL' : 'NEXT'}
              </span>
              <span className="max-w-[180px] truncate font-medium">{m.title}</span>
              {m.status !== 'upcoming' && (
                <span className="font-display text-sm font-extrabold text-white tabular-nums">
                  {m.runs}/{m.wickets}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 1. HIGH-ENERGY IPL / F1 BROADCAST STADIUM HERO */}
      <section
        id="home-hero"
        className="relative flex min-h-[70vh] w-full flex-col justify-end overflow-hidden bg-[#040711]"
      >
        <div className="absolute inset-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            id="home-hero-photo"
            src="/images/stadium-hero-real.jpg"
            alt="Packed cricket stadium under floodlights at night"
            className="h-full w-full object-cover object-center will-change-transform"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#060A16]/95 via-[#060A16]/55 to-[#060A16]/15" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060A16] via-[#060A16]/25 to-[#E11D48]/10" />
        </div>

        {/* Diagonal Broadcast Accent Slash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-0 h-full w-2 bg-gradient-to-b from-[#E11D48] via-[#F59E0B] to-transparent opacity-80"
        />

        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-col justify-between gap-8 px-4 pb-12 pt-16 sm:px-6 lg:flex-row lg:items-end">
          <div className="max-w-[600px]">
            <div className="inline-flex -skew-x-12 items-center gap-2 rounded-sm bg-gradient-to-r from-[#E11D48] to-[#BE123C] px-3.5 py-1 shadow-lg shadow-rose-950/50">
              <span className="skew-x-12 inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                {liveCount > 0 ? `${liveCount} live match ${liveCount === 1 ? 'feed' : 'feeds'} active` : 'Matchday Broadcast'}
              </span>
            </div>

            <h1 className="mt-4 font-display text-6xl font-extrabold uppercase italic leading-[0.88] tracking-[-0.02em] text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)] sm:text-7xl lg:text-[6.2rem]">
              Live Cricket.
              <br />
              <span className="bg-gradient-to-r from-amber-300 via-yellow-400 to-rose-400 bg-clip-text text-transparent">
                Ball By Ball.
              </span>
            </h1>

            <p className="mt-4 max-w-[460px] text-[15px] leading-relaxed text-slate-200/95">
              Sub-second scoreboards, interactive 3D shot charts, audio commentary,
              over predictions, and live fan chat — built for every delivery.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch?.id)}
                className="inline-flex items-center gap-2 rounded-md bg-gradient-to-r from-[#E11D48] to-[#F43F5E] px-6 py-3 font-display text-base font-extrabold uppercase italic tracking-wider text-white shadow-lg shadow-rose-900/40 transition hover:brightness-110"
              >
                Open Match Centre <ArrowUpRight className="h-4 w-4" />
              </button>

              {hasDemoSim && (
                <button
                  type="button"
                  onClick={() => onEnterView('centre', 'demo')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/50 bg-[#0D1429]/80 px-5 py-3 font-display text-base font-extrabold uppercase italic tracking-wider text-amber-300 backdrop-blur-sm transition hover:border-amber-300 hover:bg-amber-500/15"
                >
                  <Zap className="h-4 w-4" /> Watch Live Sim
                </button>
              )}

              {featuredMatch && featuredMatch.lastSeq > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenHighlightsAudio(featuredMatch.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-black/35 px-4 py-3 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-sm transition hover:border-white/45"
                >
                  <Headphones className="h-4 w-4 text-sky-400" /> Highlights
                </button>
              )}
            </div>
          </div>

          {/* Right TV-Broadcast Match Lower-Third Card */}
          <div className="flex w-full max-w-[400px] flex-col gap-3">
            {featuredMatch && (
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch.id)}
                style={{
                  background: `linear-gradient(135deg, ${fStyleA.hex}33 0%, #0D1429 48%, ${fStyleB.hex}33 100%)`,
                }}
                className="group relative w-full overflow-hidden rounded-xl border border-slate-500/35 p-5 text-left shadow-2xl backdrop-blur-md transition hover:border-amber-400/70"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#E11D48] via-[#F59E0B] to-[#38BDF8]"
                />
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-widest">
                  <span
                    className={
                      featuredMatch.status === 'active'
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }
                  >
                    {featuredMatch.status === 'active' ? '● Live Broadcast' : 'Final Result'} ·{' '}
                    {featuredMatch.format}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-300 transition group-hover:text-white">
                    Scorecard <ArrowRight className="h-3 w-3" />
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-extrabold ${fStyleA.cls}`}>
                    {fStyleA.code}
                  </span>
                  <p className="truncate text-sm font-bold text-white">
                    {featuredMatch.title}
                  </p>
                  {fTeamB && (
                    <span className={`ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-extrabold ${fStyleB.cls}`}>
                      {fStyleB.code}
                    </span>
                  )}
                </div>

                <div className="mt-4 flex items-baseline justify-between gap-3">
                  <p className="font-display text-6xl font-extrabold italic leading-none tracking-tight text-white tabular-nums">
                    {featuredMatch.runs}/{featuredMatch.wickets}
                  </p>
                  <p className="font-mono text-xs text-slate-300 tabular-nums">
                    {featuredMatch.overs} ov · CRR{' '}
                    <strong className="text-amber-300">{featuredMatch.runRate}</strong>
                  </p>
                </div>

                {featuredMatch.outcomeText && (
                  <p className="mt-3 truncate border-t border-white/10 pt-2.5 text-xs font-medium text-amber-200">
                    {featuredMatch.outcomeText}
                  </p>
                )}
              </button>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-700/50 bg-[#0D1429]/85 px-3 py-2 backdrop-blur-md">
                <p className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  Fixtures
                </p>
                <p className="font-display text-2xl font-extrabold text-white tabular-nums">
                  {cleanMatches.length}
                </p>
              </div>
              <div className="rounded-lg border border-slate-700/50 bg-[#0D1429]/85 px-3 py-2 backdrop-blur-md">
                <p className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  Players
                </p>
                <p className="font-display text-2xl font-extrabold text-sky-400 tabular-nums">
                  {leaders?.totalIndexed ?? 607}
                </p>
              </div>
              <div className="rounded-lg border border-rose-500/35 bg-[#0D1429]/85 px-3 py-2 backdrop-blur-md">
                <p className="font-mono text-[9px] font-bold uppercase tracking-widest text-rose-300">
                  Live Now
                </p>
                <p className="font-display text-2xl font-extrabold text-amber-300 tabular-nums">
                  {liveCount}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. VIBRANT DUAL-TEAM GRADIENT MATCH CENTRE GRID */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-12 sm:px-6">
        <div data-home-lift className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">
              Matchday Schedule
            </p>
            <h2 className="mt-1 font-display text-3xl font-extrabold uppercase italic tracking-tight text-white sm:text-4xl">
              Live &amp; Recent Matches
            </h2>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-700/50 bg-[#0D1429] p-1">
            {[
              { id: 'all', label: 'All' },
              { id: 'live', label: 'Live' },
              { id: 'final', label: 'Results' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMatchFilter(tab.id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                  matchFilter === tab.id
                    ? 'bg-gradient-to-r from-[#E11D48] to-[#F43F5E] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div data-home-lift className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {showDemoCard && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              style={{
                background: 'linear-gradient(135deg, rgba(234,179,8,0.22) 0%, #0D1429 48%, rgba(2,132,199,0.24) 100%)',
              }}
              className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-amber-400/50 p-5 text-left shadow-xl transition hover:-translate-y-0.5 hover:border-amber-300"
            >
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-yellow-400 via-emerald-400 to-sky-400" />
              <div>
                <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-widest">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    Live Sim · T20
                  </span>
                  <span className="text-amber-300">2.5s / Ball</span>
                </div>

                <div className="mt-4 flex items-center gap-2.5">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-extrabold ${getTeamStyle('Chennai Titans').cls}`}>
                    CSK
                  </span>
                  <p className="text-sm font-bold text-white">
                    Chennai Titans vs Mumbai Strikers
                  </p>
                  <span className={`ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-extrabold ${getTeamStyle('Mumbai Strikers').cls}`}>
                    MI
                  </span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3 text-xs font-semibold text-amber-200">
                <span>Always-on live stream</span>
                <span className="inline-flex items-center gap-1 text-white">
                  Watch <ArrowRight className="h-3.5 w-3.5" />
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
                style={{
                  background: `linear-gradient(135deg, ${styleA.hex}24 0%, #0D1429 48%, ${styleB.hex}24 100%)`,
                }}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border p-5 text-left shadow-xl transition hover:-translate-y-0.5 ${
                  isLive
                    ? 'border-emerald-400/50 hover:border-emerald-300'
                    : 'border-slate-700/50 hover:border-sky-400/60'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[3px]"
                  style={{
                    background: isLive
                      ? 'linear-gradient(90deg, #10B981, #38BDF8)'
                      : `linear-gradient(90deg, ${styleA.hex}, ${styleB.hex})`,
                  }}
                />
                <div>
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-widest">
                    <span
                      className={
                        isLive
                          ? 'text-emerald-400'
                          : m.status === 'completed'
                          ? 'text-amber-300'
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
                      <span className="font-normal text-slate-400">{m.matchDate}</span>
                    )}
                  </div>

                  <div className="mt-4 flex items-center gap-2.5">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-extrabold ${styleA.cls}`}>
                      {styleA.code}
                    </span>
                    <p className="line-clamp-1 text-sm font-bold text-white group-hover:text-amber-200">
                      {m.title}
                    </p>
                    {tB && (
                      <span className={`ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-extrabold ${styleB.cls}`}>
                        {styleB.code}
                      </span>
                    )}
                  </div>

                  {m.status !== 'upcoming' && (
                    <div className="mt-3 flex items-baseline justify-between">
                      <p className="font-display text-4xl font-extrabold italic leading-none tracking-tight text-white tabular-nums">
                        {m.runs}/{m.wickets}{' '}
                        {m.overs !== 'Live' && (
                          <span className="font-mono text-xs font-normal not-italic text-slate-400">
                            ({m.overs} ov)
                          </span>
                        )}
                      </p>
                      {m.runRate && m.runRate !== '—' && m.overs !== 'Live' && (
                        <span className="font-mono text-[11px] font-semibold text-sky-300 tabular-nums">
                          CRR {m.runRate}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-slate-300">
                  <span className="truncate">
                    {m.overs === 'Live'
                      ? 'Live score updating every 10s'
                      : m.outcomeText || (m.venue ? formatVenue(m.venue) : 'View scorecard & squads')}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-amber-300 transition group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. CHAMPIONSHIP PODIUM — ORANGE CAP & PURPLE CAP LEADERS */}
      {(topBatters.length > 0 || topBowlers.length > 0) && (
        <section className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6">
          <div data-home-lift className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-rose-400">
                Season Leaderboard
              </p>
              <h2 className="mt-1 font-display text-3xl font-extrabold uppercase italic tracking-tight text-white sm:text-4xl">
                Tournament Leaders
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onEnterView('players')}
              className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-amber-300 hover:underline"
            >
              All {leaders?.totalIndexed ?? 607} players <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div data-home-lift className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Orange Cap */}
            <div className="overflow-hidden rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-500/15 via-[#0D1429] to-[#0D1429] p-5 shadow-2xl">
              <div className="mb-4 flex items-center justify-between border-b border-amber-400/20 pb-3">
                <span className="inline-flex items-center gap-2 font-display text-xl font-extrabold uppercase italic tracking-wide text-amber-300">
                  <Flame className="h-5 w-5" /> Orange Cap · Runs
                </span>
                <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                  TOP BATTERS
                </span>
              </div>
              <div className="space-y-2.5">
                {topBatters.map((p, idx) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlayer(p.name)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition hover:border-amber-300/60 ${
                      idx === 0
                        ? 'border-amber-400/40 bg-amber-500/10'
                        : 'border-white/[0.07] bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-400/50 bg-amber-500/20 font-mono text-xs font-extrabold text-amber-100">
                        {getPlayerInitials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{p.name}</p>
                        <p className="truncate text-[11px] text-slate-300">
                          {p.teams?.[0] || 'XI'} · {p.matches} mat · HS {p.highScore}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-4xl font-extrabold italic leading-none text-amber-300 tabular-nums">
                        {p.runs}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-amber-100/70 tabular-nums">
                        SR {p.strikeRate}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Purple Cap */}
            <div className="overflow-hidden rounded-2xl border border-violet-500/35 bg-gradient-to-br from-violet-500/15 via-[#0D1429] to-[#0D1429] p-5 shadow-2xl">
              <div className="mb-4 flex items-center justify-between border-b border-violet-400/20 pb-3">
                <span className="inline-flex items-center gap-2 font-display text-xl font-extrabold uppercase italic tracking-wide text-violet-300">
                  <Trophy className="h-5 w-5" /> Purple Cap · Wickets
                </span>
                <span className="rounded bg-violet-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-200">
                  TOP BOWLERS
                </span>
              </div>
              <div className="space-y-2.5">
                {topBowlers.map((p, idx) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlayer(p.name)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition hover:border-violet-300/60 ${
                      idx === 0
                        ? 'border-violet-400/40 bg-violet-500/10'
                        : 'border-white/[0.07] bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-violet-400/50 bg-violet-500/20 font-mono text-xs font-extrabold text-violet-100">
                        {getPlayerInitials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{p.name}</p>
                        <p className="truncate text-[11px] text-slate-300">
                          {p.teams?.[0] || 'XI'} · {p.matches} mat · {p.oversBowled} ov
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-4xl font-extrabold italic leading-none text-violet-300 tabular-nums">
                        {p.wickets}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-violet-100/70 tabular-nums">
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

      {/* 4. FULL-WIDTH BROADCAST WAGON WHEEL STAGE */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6">
        <div
          data-home-lift
          className="broadcast-stripe grid grid-cols-1 gap-6 overflow-hidden rounded-2xl border border-slate-700/50 bg-[#0D1429] p-5 shadow-2xl sm:p-6 lg:grid-cols-12"
        >
          <div className="lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-sky-400">
                  Interactive 3D Stage
                </p>
                <h2 className="font-display text-3xl font-extrabold uppercase italic tracking-tight text-white">
                  Wagon Wheel
                </h2>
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
                    className={`rounded-md border px-3 py-1 text-xs font-bold uppercase tracking-wider transition ${
                      shotFilter === f.id
                        ? 'border-amber-400 bg-amber-400 text-[#060A16]'
                        : 'border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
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

          <div className="flex flex-col justify-between gap-4 border-t border-slate-700/50 pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-400">
                Shot Breakdown
              </p>
              <h3 className="mt-1 text-base font-bold text-white">
                {hasDemoSim ? 'Live Sim · Recent 72 Balls' : featuredMatch?.title || 'Match Shots'}
              </h3>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-sky-400/25 bg-[#060A16]/80 p-3">
                  <p className="font-mono text-[10px] uppercase text-sky-300">Boundaries</p>
                  <p className="mt-1 font-display text-4xl font-extrabold italic text-sky-400 tabular-nums">
                    {shotStats.bndPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {shotStats.fours} fours · {shotStats.sixes} sixes
                  </p>
                </div>
                <div className="rounded-xl border border-slate-700/60 bg-[#060A16]/80 p-3">
                  <p className="font-mono text-[10px] uppercase text-slate-400">Dot Balls</p>
                  <p className="mt-1 font-display text-4xl font-extrabold italic text-white tabular-nums">
                    {shotStats.dotPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {shotStats.singlesTwos} rotation hits
                  </p>
                </div>
              </div>

              {shotStats.topZones.length > 0 && (
                <div className="mt-5 space-y-2.5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Top Scoring Zones
                  </p>
                  {shotStats.topZones.map(([zone, runs]) => (
                    <div key={zone} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200">{zone}</span>
                        <span className="font-mono font-bold text-amber-300 tabular-nums">
                          {runs} runs
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#E11D48] via-[#F59E0B] to-[#FBBF24]"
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
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#E11D48] to-[#F43F5E] px-4 py-3 font-display text-sm font-extrabold uppercase italic tracking-wider text-white transition hover:brightness-110"
            >
              Open Full Match Analytics <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 5. FEATURE LAUNCH STRIP */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6">
        <div data-home-lift className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Activity, title: 'Ball-by-Ball & Audio', desc: 'Follow every delivery live with highlights or full-match audio commentary.', action: 'Open feed', view: 'centre', accent: 'text-emerald-400' },
            { icon: Target, title: 'Over Predictions', desc: 'Pick the runs range before an over begins and track the live leaderboard.', action: 'Predict now', view: 'centre', accent: 'text-amber-400' },
            { icon: BarChart3, title: 'Match Analytics', desc: 'Run-rate worm, over-by-over Manhattan chart, and phase splits.', action: 'View charts', view: 'analytics', accent: 'text-sky-400' },
            { icon: Users, title: 'Fantasy XI & Exchange', desc: 'Build a matchday XI and trade live match-winner & over markets.', action: 'Open Fantasy XI', view: 'fantasy', accent: 'text-rose-400' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onEnterView(item.view, featuredMatch?.id)}
                className="group flex flex-col justify-between rounded-xl border border-slate-700/50 bg-[#0D1429] p-5 text-left transition hover:-translate-y-0.5 hover:border-amber-400/50"
              >
                <div>
                  <Icon className={`h-5 w-5 ${item.accent}`} />
                  <h3 className="mt-3 font-display text-lg font-extrabold uppercase italic tracking-wide text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-slate-200 transition group-hover:text-amber-300">
                  {item.action} <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6. FOOTER */}
      <footer className="mt-8 border-t border-slate-700/40 bg-[#040711]">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-8 px-4 py-10 sm:grid-cols-3 sm:px-6">
          <div>
            <BrandLogo size="sm" />
            <p className="mt-2.5 max-w-xs text-xs leading-relaxed text-slate-500">
              Live cricket scores, scorecards, shot charts, predictions, and fan chat.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-slate-300">Sections</p>
            <div className="mt-2.5 grid grid-cols-2 gap-y-2 text-xs text-slate-400">
              <button type="button" onClick={() => onEnterView('centre', featuredMatch?.id)} className="text-left hover:text-amber-300">Match Centre</button>
              <button type="button" onClick={() => onEnterView('squads', featuredMatch?.id)} className="text-left hover:text-amber-300">Squads</button>
              <button type="button" onClick={() => onEnterView('analytics', featuredMatch?.id)} className="text-left hover:text-amber-300">Analytics</button>
              <button type="button" onClick={() => onEnterView('players')} className="text-left hover:text-amber-300">Players</button>
              <button type="button" onClick={() => onEnterView('fantasy', featuredMatch?.id)} className="text-left hover:text-amber-300">Fantasy XI</button>
              <button type="button" onClick={() => onEnterView('exchange', featuredMatch?.id)} className="text-left hover:text-amber-300">Exchange</button>
            </div>
          </div>
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-slate-300">Data Sources</p>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-500">
              Ball-by-ball archives from Cricsheet, live score summaries via ESPNcricinfo,
              and optional cached CricAPI fixtures.
            </p>
            <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
              <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
              <span>Finished matches stay read-only.</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
