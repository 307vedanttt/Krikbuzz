'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUpRight, Headphones } from 'lucide-react';
import { apiRequest } from '@/lib/api';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}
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

const CHAPTERS = [
  { id: 'hero-top', label: 'One ball' },
  { id: 'band-ledger', label: 'Match ledger' },
  { id: 'band-how', label: 'How it works' },
  { id: 'band-wagon', label: 'Wagon wheel' },
  { id: 'band-stats', label: 'Live proof' },
  { id: 'band-cta', label: 'Matchday' },
];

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
  const [activeChapter, setActiveChapter] = useState('hero-top');
  const rootRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !rootRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '#editorial-progress',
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

      const heroImg = document.querySelector('#editorial-hero-img');
      if (heroImg) {
        gsap.to(heroImg, {
          yPercent: 10,
          scale: 1.05,
          ease: 'none',
          scrollTrigger: {
            trigger: '#hero-top',
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        });
      }

      gsap.utils.toArray('[data-editorial-lift]').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 18, opacity: 0.92 },
          {
            y: 0,
            opacity: 1,
            duration: 0.65,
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
    if (typeof window === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActiveChapter(visible[0].target.id);
        }
      },
      { threshold: [0.3, 0.55], rootMargin: '-12% 0px -30% 0px' }
    );
    CHAPTERS.forEach((ch) => {
      const el = document.getElementById(ch.id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    apiRequest('/api/players/leaders')
      .then((res) => {
        if (alive) setLeaders(res);
      })
      .catch(() => {});

    const previewMatchId = featuredMatch?.id || (hasDemoSim ? 'demo' : null);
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

  function jumpTo(id) {
    setActiveChapter(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div ref={rootRef} className="font-editorial-body w-full overflow-x-clip bg-[#F2F4F1] text-[#14191F]">
      {/* Hairline Signal Crimson Progress Bar */}
      <div
        id="editorial-progress"
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-[#AD1049]"
        style={{ transform: 'scaleX(0)' }}
      />

      {/* 1. FULL-BLEED CINEMATIC STADIUM HERO (#top) — Zero splash gate, instant live data */}
      <section
        id="hero-top"
        className="relative flex min-h-[calc(100vh-52px)] w-full flex-col justify-between overflow-hidden bg-[#121B1D] text-[#F2F4F1]"
      >
        <div className="absolute inset-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            id="editorial-hero-img"
            src="/images/stadium-hero-real.jpg"
            alt="International cricket stadium illuminated under floodlights"
            className="h-full w-full object-cover object-center will-change-transform"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#121B1D]/90 via-[#121B1D]/45 to-[#121B1D]/25" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121B1D]/90 via-transparent to-[#121B1D]/45" />
        </div>

        {/* Quiet Corner Disclaimers / Mission Telemetry */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] items-center justify-between px-5 pt-6 sm:px-10">
          <p className="font-editorial-body text-xs italic text-zinc-200/80">
            Live stadium stream · real recorded deliveries
          </p>
          <p className="hidden font-mono text-[10.5px] uppercase tracking-[0.22em] text-[#4CC3D1] sm:block">
            {liveCount > 0 ? `${liveCount} LIVE · ` : ''}WS &lt; 10MS · {cleanMatches.length} FIXTURES
          </p>
        </div>

        {/* Center-Left Architectural Headline + Low-Profile Right Score Plate */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-between gap-10 px-5 pb-10 pt-14 sm:px-10 lg:flex-row lg:items-end lg:pb-14">
          <div className="max-w-[540px]">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.24em] text-[#4CC3D1]">
              India · Matchday Desk · Zero Missed Deliveries
            </p>
            <h1 className="font-editorial mt-3 text-[4.4rem] font-extrabold leading-[0.88] tracking-[-0.015em] text-[#F7F3EA] sm:text-[6rem] lg:text-[7rem]">
              One ball.
              <br />
              Every seat.
            </h1>
            <p className="mt-5 max-w-[440px] text-[15px] leading-[1.6] text-zinc-200/90">
              Sub-second scoreboards, ordered replay after any signal drop,
              interactive 3D Wagon Wheel plots, and grounded match Q&amp;A.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch?.id)}
                className="inline-flex items-center gap-2 rounded-[2px] bg-[#F2F4F1] px-6 py-3 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#14191F] transition hover:bg-white"
              >
                Open Match Centre <ArrowUpRight className="h-3.5 w-3.5" />
              </button>

              {featuredMatch && featuredMatch.lastSeq > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenHighlightsAudio(featuredMatch.id)}
                  className="inline-flex items-center gap-2 rounded-[2px] border border-white/40 bg-[#121B1D]/80 px-5 py-3 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F2F4F1] transition hover:border-white hover:bg-[#121B1D]"
                >
                  <Headphones className="h-3.5 w-3.5" /> Highlights Audio
                </button>
              )}
            </div>
          </div>

          {featuredMatch && (() => {
            const fStyleA = getTeamStyle(fTeamA);
            const fStyleB = getTeamStyle(fTeamB);
            return (
            <button
              type="button"
              onClick={() => onEnterView('centre', featuredMatch.id)}
              style={{
                background: `linear-gradient(135deg, ${fStyleA.hex}28 0%, rgba(18,27,29,0.92) 48%, ${fStyleB.hex}28 100%)`,
              }}
              className="group relative w-full max-w-[360px] overflow-hidden rounded-[2px] border border-white/25 p-5 text-left transition hover:border-[#F7F3EA]"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[3px]"
                style={{ background: `linear-gradient(90deg, ${fStyleA.hex}, ${fStyleB.hex})` }}
              />
              <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.2em]">
                <span className={featuredMatch.status === 'active' ? 'text-[#4CC3D1]' : 'text-zinc-200'}>
                  {featuredMatch.status === 'active' ? 'Live Now' : 'Final Result'} · {featuredMatch.format}
                </span>
                <span className="text-zinc-200 group-hover:text-white">Scorecard ↗</span>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] font-mono text-[8px] font-bold text-white"
                  style={{ backgroundColor: fStyleA.hex }}
                >
                  {fStyleA.code}
                </span>
                <p className="truncate text-sm font-semibold text-white">
                  {featuredMatch.title}
                </p>
                {fTeamB && (
                  <span
                    className="ml-auto flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] font-mono text-[8px] font-bold text-white"
                    style={{ backgroundColor: fStyleB.hex }}
                  >
                    {fStyleB.code}
                  </span>
                )}
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-3">
                <p className="font-editorial text-5xl font-extrabold leading-none text-[#F7F3EA] tabular-nums">
                  {featuredMatch.runs}/{featuredMatch.wickets}
                </p>
                <p className="font-mono text-[11px] text-zinc-200 tabular-nums">
                  {featuredMatch.overs} ov · CRR {featuredMatch.runRate}
                </p>
              </div>
              <p className="mt-2.5 truncate border-t border-white/15 pt-2 text-xs italic text-zinc-200">
                {featuredMatch.outcomeText || `${fStyleA.code} vs ${fStyleB.code}`}
              </p>
            </button>
            );
          })()}
        </div>

        {/* Minimal 6-Chapter Bottom Scrubber (left-aligned to hero grid) */}
        <div className="relative z-10 w-full border-t border-white/15 bg-[#121B1D]/90">
          <div className="no-scrollbar mx-auto flex w-full max-w-[1440px] items-center overflow-x-auto px-5 sm:px-10">
            {CHAPTERS.map((ch, idx) => {
              const active = activeChapter === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => jumpTo(ch.id)}
                  className={`relative shrink-0 py-3.5 font-mono text-[10px] uppercase tracking-[0.18em] transition ${
                    idx === 0 ? 'pl-0 pr-5' : 'px-5'
                  } ${
                    active ? 'text-[#F7F3EA]' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {ch.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#AD1049]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. DRAFTING PAPER BAND — UNBOXED LIVE MATCH LEDGER (#band-ledger) */}
      <section
        id="band-ledger"
        className="w-full border-b border-[#14191F]/15 bg-[#F2F4F1] py-20 text-[#14191F] sm:py-24"
      >
        <div data-editorial-lift className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#14191F] pb-5">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[#AD1049]">
                Match Ledger · Live &amp; Archived
              </p>
              <h2 className="font-editorial mt-2 text-5xl font-extrabold leading-[0.94] tracking-[-0.01em] sm:text-6xl">
                Every score, live now.
              </h2>
            </div>
            <p className="max-w-sm text-xs italic text-[#4B5563]">
              Real database records — unlike static mock dashboards, every row below opens a working match centre.
            </p>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#14191F]/15 border-b border-[#14191F]/15 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-3">
            {hasDemoSim && (
              <button
                type="button"
                onClick={() => onEnterView('centre', 'demo')}
                className="group flex flex-col justify-between p-6 text-left transition hover:bg-white"
              >
                <div>
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em]">
                    <span className="text-[#AD1049] font-bold">● Simulator · T20</span>
                    <span className="rounded-[2px] border border-[#14191F]/25 px-1.5 py-0.5 text-[9px] text-[#14191F]">
                      ID: DEMO
                    </span>
                  </div>
                  <p className="font-editorial mt-4 text-3xl font-extrabold leading-none text-[#14191F] group-hover:text-[#AD1049]">
                    Live Test Simulator
                  </p>
                  <p className="mt-2 font-mono text-xs text-[#4B5563]">
                    Synthetic looping feed for WebSocket &amp; load tests
                  </p>
                </div>
                <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-[#14191F] group-hover:text-[#AD1049]">
                  Enter live match ↗
                </p>
              </button>
            )}

            {ledgerMatches.map((m) => {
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
                  style={{
                    background: `linear-gradient(135deg, ${styleA.hex}14 0%, #FFFFFF 48%, ${styleB.hex}14 100%)`,
                  }}
                  className="group relative flex flex-col justify-between overflow-hidden border-t border-[#14191F]/15 p-6 text-left transition hover:brightness-[0.98]"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[3px]"
                    style={{ background: `linear-gradient(90deg, ${styleA.hex}, ${styleB.hex})` }}
                  />
                  <div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.18em]">
                      <span className={isLive ? 'font-bold text-[#AD1049]' : 'text-[#4B5563]'}>
                        {isLive ? '● Live' : isUpcoming ? 'Upcoming' : 'Final'} · {m.format}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="rounded-[2px] px-1.5 py-0.5 text-[9px] font-bold text-white"
                          style={{ backgroundColor: styleA.hex }}
                        >
                          {styleA.code}
                        </span>
                        {tB && (
                          <span
                            className="rounded-[2px] px-1.5 py-0.5 text-[9px] font-bold text-white"
                            style={{ backgroundColor: styleB.hex }}
                          >
                            {styleB.code}
                          </span>
                        )}
                      </span>
                    </div>

                    <p className="font-editorial mt-4 line-clamp-1 text-3xl font-extrabold leading-none text-[#14191F] group-hover:text-[#AD1049]">
                      {m.title}
                    </p>

                    {isUpcoming ? (
                      <p className="mt-3 font-mono text-xs uppercase tracking-[0.16em] text-[#6B7280]">
                        Toss &amp; lineups pending
                      </p>
                    ) : (
                      <div className="mt-3 flex items-baseline gap-3">
                        <span className="font-editorial text-4xl font-extrabold leading-none text-[#14191F] tabular-nums">
                          {m.runs}/{m.wickets}
                        </span>
                        {m.overs !== 'Live' && (
                          <span className="font-mono text-[11px] text-[#4B5563] tabular-nums">
                            {m.overs} ov · CRR {m.runRate}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="mt-5 truncate font-mono text-[10px] uppercase tracking-[0.14em] text-[#4B5563] group-hover:text-[#14191F]">
                    {m.status === 'active' && m.overs === 'Live'
                      ? 'Live summary feed ↗'
                      : m.status === 'upcoming'
                      ? (m.venue ? formatVenue(m.venue) : 'Scheduled fixture ↗')
                      : m.outcomeText || (m.venue ? formatVenue(m.venue) : 'Open scorecard ↗')}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. ESPRESSO LEATHER UMBER BAND — 6-STAGE PIPELINE (#band-how) */}
      <section
        id="band-how"
        className="topo-arcs w-full bg-[#3D2817] py-20 text-[#F7F3EA] sm:py-24"
      >
        <div data-editorial-lift className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#E6D8C3]/80">
            Six-Stage Match Engine
          </p>
          <h2 className="font-editorial mt-2 text-5xl font-extrabold leading-[0.94] sm:text-6xl">
            How it runs.
          </h2>

          <div className="mt-14 grid grid-cols-1 gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { code: 'A', title: 'Live Scoring', desc: 'Official deliveries recorded with monotonic integer seq, exact legal-ball overs, and run rate.' },
              { code: 'B', title: 'Sub-Second Sync', desc: 'WebSocket hub fans out every delivery to 50+ concurrent clients in ~3 ms.' },
              { code: 'C', title: 'Gapless Catch-Up', desc: 'Dropped network? Reconnect sends ?since=seq and replays every missed ball in order.' },
              { code: 'D', title: 'Over Predictions', desc: 'Lock 0–5, 6–10, or 11+ before the over begins; scored +10 exact / +3 adjacent.' },
              { code: 'E', title: 'Moderated Chat', desc: 'Live fan room enforcing 5 messages / 10s rate limits and HTTP 422 abuse blocking.' },
              { code: 'F', title: 'Grounded Q&A & Audio', desc: 'Answers strictly from recorded deliveries, refuses missing data, and speaks highlights live.', accent: true },
            ].map((step) => (
              <div
                key={step.code}
                className={`border-t pt-5 ${
                  step.accent
                    ? 'border-solid border-[#AD1049]'
                    : 'border-dashed border-[#F7F3EA]/30'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-bold ${
                      step.accent
                        ? 'bg-[#AD1049] text-white'
                        : 'border border-[#F7F3EA]/45 text-[#F7F3EA]'
                    }`}
                  >
                    {step.code}
                  </span>
                  <h3 className="font-editorial text-2xl font-bold tracking-wide text-[#F7F3EA]">
                    {step.title}
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#E6D8C3]/85">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. SAGE-MOSS OUTFIELD BAND — WARM IVORY CAD MAT 3D WAGON WHEEL (#band-wagon) */}
      <section
        id="band-wagon"
        className="topo-arcs w-full bg-[#6B7E58] py-20 text-[#14191F] sm:py-24"
      >
        <div data-editorial-lift className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-[#14191F]/80">
                Interactive Shot Plot · Live Data
              </p>
              <h2 className="font-editorial mt-2 text-5xl font-extrabold leading-[0.94] text-[#F7F3EA] sm:text-6xl">
                Every shot. Mapped in 3D.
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
                  className={`rounded-[2px] border px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition ${
                    shotFilter === f.id
                      ? 'border-[#14191F] bg-[#14191F] text-[#F7F3EA]'
                      : 'border-[#14191F]/40 bg-[#F7F3EA]/20 text-[#14191F] hover:bg-[#F7F3EA]/45'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Warm Ivory CAD Mat Frame */}
          <div className="rounded-[2px] border border-[#14191F] bg-[#F7F3EA] p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#14191F]/15 pb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-[#14191F]">
              <span>Interactive 3D Viewport · Drag to Orbit</span>
              <span className="italic normal-case text-[#4B5563]">
                {featuredMatch?.title || 'Recorded match deliveries'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="overflow-hidden border border-[#14191F]/80 bg-[#121B1D] lg:col-span-9">
                <HawkEye3DWagonWheel
                  balls={previewBalls}
                  activeZone={null}
                  shotFilter={shotFilter}
                  editorial
                />
              </div>

              <div className="flex flex-col justify-between gap-4 lg:col-span-3">
                <div className="space-y-4">
                  <div className="border-t border-[#14191F] pt-3">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[#AD1049]">
                      Boundary Rate
                    </p>
                    <p className="font-editorial mt-1 text-5xl font-extrabold leading-none tabular-nums">
                      {shotStats.bndPct}%
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-[#4B5563]">
                      {shotStats.fours} fours · {shotStats.sixes} sixes
                    </p>
                  </div>

                  <div className="border-t border-[#14191F]/25 pt-3">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[#4B5563]">
                      Dot Pressure
                    </p>
                    <p className="font-editorial mt-1 text-5xl font-extrabold leading-none tabular-nums">
                      {shotStats.dotPct}%
                    </p>
                  </div>

                  {shotStats.topZones.length > 0 && (
                    <div className="space-y-2 border-t border-[#14191F]/25 pt-3">
                      <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#14191F]">
                        Top Scoring Zones
                      </p>
                      {shotStats.topZones.map(([zone, runs]) => (
                        <div key={zone} className="space-y-1">
                          <div className="flex justify-between font-mono text-[10.5px]">
                            <span>{zone}</span>
                            <span className="font-bold text-[#AD1049]">{runs}r</span>
                          </div>
                          <div className="h-[3px] w-full bg-[#14191F]/15">
                            <div
                              className="h-full bg-[#14191F]"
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
                  className="w-full rounded-[2px] bg-[#14191F] px-4 py-3 font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#F7F3EA] transition hover:bg-[#AD1049]"
                >
                  Open Full Analytics ↗
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. DRAFTING PAPER BAND — REAL 4-COLUMN KPIs & SEASON LEADERS (#band-stats) */}
      <section
        id="band-stats"
        className="w-full border-b border-[#14191F]/15 bg-[#F2F4F1] py-20 text-[#14191F] sm:py-24"
      >
        <div data-editorial-lift className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[#AD1049]">
            Live System Readout
          </p>
          <h2 className="font-editorial mt-2 text-5xl font-extrabold leading-[0.94] sm:text-6xl">
            Real numbers. Right now.
          </h2>

          {/* 4-Column Unboxed Live KPI Strip */}
          <div className="mt-10 grid grid-cols-2 border-t border-[#14191F] lg:grid-cols-4">
            {[
              { label: 'Total Fixtures', val: String(cleanMatches.length), sub: 'Real & live simulator' },
              { label: 'Ball-by-Ball Archives', val: String(archiveCount), sub: 'Full 2-innings XI' },
              { label: 'Indexed Players', val: String(leaders?.totalIndexed ?? 607), sub: 'Career & form records' },
              { label: '50-Client WS Spread', val: '3 ms', sub: 'Target under 1,000 ms' },
            ].map((kpi, idx) => (
              <div
                key={kpi.label}
                className={`py-8 ${idx > 0 ? 'lg:border-l lg:border-[#14191F]/15 lg:pl-8' : ''} ${
                  idx % 2 === 1 ? 'border-l border-[#14191F]/15 pl-6 lg:pl-8' : 'pr-6'
                }`}
              >
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#4B5563]">
                  {kpi.label}
                </p>
                <p className="font-editorial mt-2 text-6xl font-extrabold leading-none text-[#14191F] tabular-nums">
                  {kpi.val}
                </p>
                <p className="mt-2 text-xs italic text-[#6B7280]">{kpi.sub}</p>
              </div>
            ))}
          </div>

          {/* Unboxed Hairline Season Leaders */}
          {(topBatters.length > 0 || topBowlers.length > 0) && (
            <div className="mt-14 grid grid-cols-1 gap-12 border-t border-[#14191F]/15 pt-10 lg:grid-cols-2">
              <div>
                <div className="flex items-baseline justify-between border-b border-[#14191F] pb-2.5">
                  <h3 className="font-editorial text-2xl font-extrabold uppercase tracking-wide">
                    Most Runs
                  </h3>
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#AD1049]">
                    Runs · SR
                  </span>
                </div>
                <div className="divide-y divide-[#14191F]/15">
                  {topBatters.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => onSelectPlayer(p.name)}
                      className="flex w-full items-center justify-between py-3.5 text-left transition hover:bg-white/70"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#AD1049]/35 font-mono text-[10px] font-bold text-[#AD1049]">
                          {getPlayerInitials(p.name)}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[#14191F]">{p.name}</p>
                          <p className="font-mono text-[10px] text-[#6B7280]">
                            {p.teams?.[0] || 'XI'} · {p.matches} mat · HS {p.highScore}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-editorial text-3xl font-extrabold leading-none text-[#14191F] tabular-nums">
                          {p.runs}
                        </p>
                        <p className="font-mono text-[10px] text-[#6B7280]">SR {p.strikeRate}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between border-b border-[#14191F] pb-2.5">
                  <h3 className="font-editorial text-2xl font-extrabold uppercase tracking-wide">
                    Most Wickets
                  </h3>
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6B7E58]">
                    Wkts · Econ
                  </span>
                </div>
                <div className="divide-y divide-[#14191F]/15">
                  {topBowlers.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => onSelectPlayer(p.name)}
                      className="flex w-full items-center justify-between py-3.5 text-left transition hover:bg-white/70"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#14191F]/25 font-mono text-[10px] font-bold text-[#14191F]">
                          {getPlayerInitials(p.name)}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[#14191F]">{p.name}</p>
                          <p className="font-mono text-[10px] text-[#6B7280]">
                            {p.teams?.[0] || 'XI'} · {p.matches} mat · {p.oversBowled} ov
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-editorial text-3xl font-extrabold leading-none text-[#14191F] tabular-nums">
                          {p.wickets}
                        </p>
                        <p className="font-mono text-[10px] text-[#6B7280]">Econ {p.economy}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 6. DEEP CHARCOAL-NAVY BAND — ENGINEERING CAPABILITIES */}
      <section className="topo-arcs w-full bg-[#1A1F27] py-20 text-[#F2F4F1] sm:py-24">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-12 px-5 sm:px-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#AD1049]">
              Built To Hold
            </p>
            <h2 className="font-editorial mt-3 text-4xl font-extrabold leading-[0.95] sm:text-5xl">
              Built for matchday, not a slide deck.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:col-span-8">
            {[
              { glyph: '□', title: 'Reconnect Catch-Up', desc: 'Click the live status pill to simulate an 8-second drop and watch every missed ball replay in exact seq order.' },
              { glyph: '○', title: 'Grounded AI Q&A', desc: 'Answers strictly from recorded deliveries and explicitly refuses unrecorded questions like tomorrow’s weather.' },
              { glyph: '△', title: 'Moderated Live Chat', desc: 'Realtime match room with 5 messages / 10s rate limits (HTTP 429) and abuse blocking (HTTP 422).' },
              { glyph: '+', title: 'Offline Scorecard PWA', desc: 'Service worker and local cache keep the latest scorecard readable even when signal drops.' },
            ].map((item) => (
              <div key={item.title} className="border-t border-white/15 pt-5">
                <span className="font-mono text-sm font-bold text-[#AD1049]">{item.glyph}</span>
                <h3 className="font-editorial mt-2 text-2xl font-bold tracking-wide text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. FULL-BLEED SIGNAL CRIMSON FINALE CTA (#band-cta) */}
      <section id="band-cta" className="w-full bg-[#AD1049] py-20 text-[#F7F3EA] sm:py-24">
        <div data-editorial-lift className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-end gap-12 px-5 sm:px-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="font-editorial max-w-3xl text-5xl font-extrabold leading-[0.94] sm:text-7xl">
              Sixty seconds. One live ball. Follow it.
            </h2>

            <div className="mt-10 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterView('centre', hasDemoSim ? 'demo' : featuredMatch?.id)}
                className="inline-flex items-center gap-2 rounded-[2px] bg-[#F7F3EA] px-6 py-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#AD1049] transition hover:bg-white"
              >
                Open Match Centre <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onEnterView('squads', featuredMatch?.id)}
                className="rounded-[2px] border border-[#F7F3EA]/60 px-5 py-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#F7F3EA] transition hover:bg-white/10"
              >
                Squads
              </button>
              <button
                type="button"
                onClick={() => onEnterView('players')}
                className="rounded-[2px] border border-[#F7F3EA]/60 px-5 py-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#F7F3EA] transition hover:bg-white/10"
              >
                Players
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-1 lg:gap-4">
            {[
              { n: '01', text: 'Open the live feed and watch deliveries arrive with 3D shot plots.' },
              { n: '02', text: 'Click the live status pill to simulate a drop and replay missed balls.' },
              { n: '03', text: 'Predict an over, test chat moderation, and ask the match anything.' },
            ].map((s) => (
              <div key={s.n} className="flex gap-4 border-t border-[#F7F3EA]/35 pt-3">
                <span className="font-mono text-[11px] font-bold text-[#F7F3EA]/75">{s.n}</span>
                <p className="text-sm leading-snug text-[#F7F3EA]/95">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. EDITORIAL FOOTER */}
      <footer className="w-full bg-[#F2F4F1] py-8 text-[#14191F]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#4B5563] sm:px-10">
          <BrandLogo size="sm" tone="light" />
          <span>Data sources: Cricsheet &amp; ESPNcricinfo</span>
        </div>
      </footer>
    </div>
  );
}
