'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Headphones,
  MessageSquare,
  Target,
  Users,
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

  const topBatters = (leaders?.topRunScorers || []).slice(0, 4);
  const topBowlers = (leaders?.topWicketTakers || []).slice(0, 4);
  const tickerMatches = cleanMatches.slice(0, 8);
  const [fTeamA, fTeamB] = splitTeams(featuredMatch?.title || '');

  return (
    <div ref={rootRef} className="w-full overflow-x-clip bg-[#F6F5F0] text-[#111827]">
      {/* 0. QUIET, CLEAN LIVE SCORE STRIP */}
      <div className="w-full border-b border-[#E2E0D8] bg-white">
        <div className="no-scrollbar mx-auto flex w-full max-w-[1440px] items-center gap-2 overflow-x-auto px-4 py-2 sm:px-8">
          <span className="shrink-0 pr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6B7280]">
            Scores
          </span>
          {hasDemoSim && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#0F5132]/30 bg-[#0F5132]/[0.06] px-3 py-1 text-xs font-medium text-[#0F5132] transition hover:bg-[#0F5132]/10"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#0F5132]" />
              <span>Live Sim · CSK vs MI</span>
            </button>
          )}
          {tickerMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onEnterView('centre', m.id)}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#E2E0D8] bg-[#F6F5F0] px-3 py-1 text-xs text-[#374151] transition hover:border-[#0F5132]/40 hover:text-[#111827]"
            >
              <span
                className={`font-mono text-[9.5px] font-bold ${
                  m.status === 'active' ? 'text-[#0F5132]' : 'text-[#991B1B]'
                }`}
              >
                {m.status === 'active' ? 'LIVE' : m.status === 'completed' ? 'FINAL' : 'NEXT'}
              </span>
              <span className="max-w-[180px] truncate font-medium">{m.title}</span>
              {m.status !== 'upcoming' && (
                <span className="font-mono text-[11px] font-semibold text-[#111827] tabular-nums">
                  {m.runs}/{m.wickets}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 1. EDITORIAL STADIUM HERO (Clean photography, zero neon/gradient-text slop) */}
      <section className="mx-auto w-full max-w-[1440px] px-4 pt-6 sm:px-8 sm:pt-8">
        <div className="relative overflow-hidden rounded-2xl bg-[#111827] shadow-[0_20px_50px_-30px_rgba(17,24,39,0.55)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/stadium-hero-real.jpg"
            alt="Packed cricket stadium under floodlights"
            className="h-[460px] w-full object-cover object-center sm:h-[500px]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B1210]/90 via-[#0B1210]/55 to-[#0B1210]/15" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1210]/80 via-transparent to-transparent" />

          <div className="absolute inset-0 flex flex-col justify-between gap-6 p-6 sm:p-10 lg:flex-row lg:items-end">
            <div className="max-w-[520px]">
              <p className="inline-flex items-center gap-2 text-xs font-medium text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {liveCount > 0
                  ? `${liveCount} live match ${liveCount === 1 ? 'feed' : 'feeds'} active`
                  : 'Live & archived cricket'}
              </p>

              <h1 className="mt-3 text-4xl font-bold leading-[1.06] tracking-[-0.025em] text-white sm:text-5xl lg:text-[3.5rem]">
                Every delivery,
                <br />
                as it happens.
              </h1>

              <p className="mt-4 max-w-[430px] text-[15px] leading-relaxed text-zinc-200/90">
                Live scorecards, ball-by-ball commentary, shot charts, over predictions,
                and fan chat — built cleanly for matchday.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onEnterView('centre', featuredMatch?.id)}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-[#111827] transition hover:bg-[#F6F5F0]"
                >
                  Open Match Centre <ArrowUpRight className="h-4 w-4" />
                </button>

                {hasDemoSim && (
                  <button
                    type="button"
                    onClick={() => onEnterView('centre', 'demo')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-black/25 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-sm transition hover:border-white/60 hover:bg-white/10"
                  >
                    Watch Live Sim
                  </button>
                )}

                {featuredMatch && featuredMatch.lastSeq > 5 && (
                  <button
                    type="button"
                    onClick={() => onOpenHighlightsAudio(featuredMatch.id)}
                    className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-medium text-zinc-200 transition hover:text-white"
                  >
                    <Headphones className="h-4 w-4" /> Highlights
                  </button>
                )}
              </div>
            </div>

            {/* Clean White Editorial Match Card floating on the right */}
            {featuredMatch && (
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch.id)}
                className="group w-full max-w-[350px] rounded-xl bg-white p-5 text-left text-[#111827] shadow-xl transition hover:-translate-y-0.5"
              >
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
                  <span
                    className={
                      featuredMatch.status === 'active'
                        ? 'text-[#0F5132]'
                        : 'text-[#991B1B]'
                    }
                  >
                    {featuredMatch.status === 'active' ? 'Live' : 'Final'} ·{' '}
                    {featuredMatch.format}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#6B7280] group-hover:text-[#0F5132]">
                    Scorecard <ArrowRight className="h-3 w-3" />
                  </span>
                </div>

                <p className="mt-2.5 truncate text-sm font-semibold text-[#111827]">
                  {featuredMatch.title}
                </p>

                <div className="mt-3 flex items-baseline justify-between gap-3">
                  <p className="font-display text-5xl font-extrabold leading-none text-[#111827] tabular-nums">
                    {featuredMatch.runs}/{featuredMatch.wickets}
                  </p>
                  <p className="font-mono text-xs text-[#4B5563] tabular-nums">
                    {featuredMatch.overs} ov · CRR {featuredMatch.runRate}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[#E2E0D8] pt-2.5 text-xs text-[#4B5563]">
                  <span className="truncate">
                    {featuredMatch.outcomeText ||
                      `${getTeamStyle(fTeamA).code} vs ${getTeamStyle(fTeamB).code}`}
                  </span>
                </div>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. CLEAN WHITE MATCH CARDS GRID */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-12 sm:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E0D8] pb-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
              Matches
            </h2>
            <p className="mt-1 text-sm text-[#4B5563]">
              Live fixtures and full archived scorecards.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#E2E0D8] bg-white p-1">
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
                    ? 'bg-[#0F5132] text-white'
                    : 'text-[#4B5563] hover:text-[#111827]'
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
              className="group flex flex-col justify-between rounded-xl border border-[#0F5132]/30 bg-white p-5 text-left shadow-[0_1px_3px_rgba(17,24,39,0.04)] transition hover:border-[#0F5132]"
            >
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1.5 text-[#0F5132]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0F5132]" />
                    Live Sim · T20
                  </span>
                  <span className="font-mono text-[10px] font-normal text-[#6B7280]">
                    Every 2.5s
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white"
                    style={{ backgroundColor: getTeamStyle('Chennai Titans').hex }}
                  >
                    CSK
                  </span>
                  <p className="text-sm font-semibold text-[#111827] group-hover:text-[#0F5132]">
                    Chennai Titans vs Mumbai Strikers
                  </p>
                  <span
                    className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white"
                    style={{ backgroundColor: getTeamStyle('Mumbai Strikers').hex }}
                  >
                    MI
                  </span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#ECEAE3] pt-3 text-xs text-[#4B5563]">
                <span>Always-on demo match</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#0F5132]">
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
                className="group flex flex-col justify-between rounded-xl border border-[#E2E0D8] bg-white p-5 text-left shadow-[0_1px_3px_rgba(17,24,39,0.04)] transition hover:border-[#0F5132]/60"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider">
                    <span
                      className={
                        isLive
                          ? 'inline-flex items-center gap-1.5 text-[#0F5132]'
                          : m.status === 'completed'
                          ? 'text-[#991B1B]'
                          : 'text-[#4B5563]'
                      }
                    >
                      {isLive && <span className="h-1.5 w-1.5 rounded-full bg-[#0F5132]" />}
                      {isLive ? 'Live' : m.status === 'completed' ? 'Final' : 'Upcoming'} ·{' '}
                      {m.format}
                    </span>
                    {m.matchDate && (
                      <span className="font-mono text-[10px] font-normal text-[#6B7280]">
                        {m.matchDate}
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white"
                      style={{ backgroundColor: styleA.hex }}
                    >
                      {styleA.code}
                    </span>
                    <p className="line-clamp-1 text-sm font-semibold text-[#111827] group-hover:text-[#0F5132]">
                      {m.title}
                    </p>
                    {tB && (
                      <span
                        className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white"
                        style={{ backgroundColor: styleB.hex }}
                      >
                        {styleB.code}
                      </span>
                    )}
                  </div>

                  {m.status !== 'upcoming' && (
                    <div className="mt-3.5 flex items-baseline justify-between">
                      <p className="font-display text-4xl font-extrabold leading-none text-[#111827] tabular-nums">
                        {m.runs}/{m.wickets}{' '}
                        {m.overs !== 'Live' && (
                          <span className="font-mono text-xs font-normal text-[#6B7280]">
                            ({m.overs} ov)
                          </span>
                        )}
                      </p>
                      {m.runRate && m.runRate !== '—' && m.overs !== 'Live' && (
                        <span className="font-mono text-[11px] text-[#4B5563] tabular-nums">
                          CRR {m.runRate}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#ECEAE3] pt-3 text-xs text-[#4B5563]">
                  <span className="truncate">
                    {m.status === 'active' && m.overs === 'Live'
                      ? 'Live score updating every 10s'
                      : m.status === 'upcoming'
                      ? (m.venue ? formatVenue(m.venue) : 'Upcoming fixture')
                      : m.outcomeText || (m.venue ? formatVenue(m.venue) : 'View scorecard')}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6B7280] transition group-hover:translate-x-0.5 group-hover:text-[#0F5132]" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. EDITORIAL SEASON LEADERS (Clean paper tables — zero neon/purple glow boxes) */}
      {(topBatters.length > 0 || topBowlers.length > 0) && (
        <section className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E0D8] pb-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
                Season Leaders
              </h2>
              <p className="mt-1 text-sm text-[#4B5563]">
                Leading run-scorers and wicket-takers across indexed matches.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterView('players')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F5132] hover:underline"
            >
              Browse all {leaders?.totalIndexed ?? 607} players <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Run Scorers */}
            <div className="rounded-xl border border-[#E2E0D8] bg-white p-5 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
              <div className="mb-3 flex items-center justify-between border-b border-[#ECEAE3] pb-2.5">
                <h3 className="text-sm font-bold text-[#111827]">Most Runs</h3>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B7280]">
                  Runs · SR
                </span>
              </div>
              <div className="divide-y divide-[#ECEAE3]">
                {topBatters.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlayer(p.name)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-[#F6F5F0]/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#991B1B]/10 font-mono text-[11px] font-bold text-[#991B1B]">
                        {getPlayerInitials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">{p.name}</p>
                        <p className="truncate text-xs text-[#6B7280]">
                          {p.teams?.[0] || 'XI'} · {p.matches} mat · HS {p.highScore}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-3xl font-extrabold leading-none text-[#111827] tabular-nums">
                        {p.runs}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-[#6B7280] tabular-nums">
                        SR {p.strikeRate}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Wicket Takers */}
            <div className="rounded-xl border border-[#E2E0D8] bg-white p-5 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
              <div className="mb-3 flex items-center justify-between border-b border-[#ECEAE3] pb-2.5">
                <h3 className="text-sm font-bold text-[#111827]">Most Wickets</h3>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B7280]">
                  Wkts · Econ
                </span>
              </div>
              <div className="divide-y divide-[#ECEAE3]">
                {topBowlers.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlayer(p.name)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-[#F6F5F0]/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F5132]/10 font-mono text-[11px] font-bold text-[#0F5132]">
                        {getPlayerInitials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">{p.name}</p>
                        <p className="truncate text-xs text-[#6B7280]">
                          {p.teams?.[0] || 'XI'} · {p.matches} mat · {p.oversBowled} ov
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-3xl font-extrabold leading-none text-[#111827] tabular-nums">
                        {p.wickets}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-[#6B7280] tabular-nums">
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

      {/* 4. WAGON WHEEL — FRAMED INSIDE A CRISP WHITE EDITORIAL MAT */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-10 sm:px-8">
        <div className="grid grid-cols-1 gap-6 rounded-2xl border border-[#E2E0D8] bg-white p-5 shadow-[0_1px_3px_rgba(17,24,39,0.04)] sm:p-7 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-[#111827]">
                  Wagon Wheel
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  Drag to orbit the field and filter scoring shots.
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
                    className={`rounded-md border px-3 py-1 text-xs font-semibold transition ${
                      shotFilter === f.id
                        ? 'border-[#0F5132] bg-[#0F5132] text-white'
                        : 'border-[#E2E0D8] text-[#4B5563] hover:border-[#0F5132]/50 hover:text-[#111827]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-xl bg-[#0F1215] p-3">
              <HawkEye3DWagonWheel
                balls={previewBalls}
                activeZone={null}
                shotFilter={shotFilter}
              />
            </div>
          </div>

          <div className="flex flex-col justify-between gap-5 border-t border-[#ECEAE3] pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#0F5132]">
                Shot Summary
              </p>
              <h3 className="mt-1 text-base font-bold text-[#111827]">
                {hasDemoSim ? 'Live Sim · Recent 72 Balls' : featuredMatch?.title || 'Match Shots'}
              </h3>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#E2E0D8] bg-[#F6F5F0] p-3.5">
                  <p className="font-mono text-[10px] uppercase text-[#6B7280]">Boundaries</p>
                  <p className="mt-1 font-display text-4xl font-extrabold text-[#111827] tabular-nums">
                    {shotStats.bndPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#4B5563]">
                    {shotStats.fours} fours · {shotStats.sixes} sixes
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E0D8] bg-[#F6F5F0] p-3.5">
                  <p className="font-mono text-[10px] uppercase text-[#6B7280]">Dot Balls</p>
                  <p className="mt-1 font-display text-4xl font-extrabold text-[#111827] tabular-nums">
                    {shotStats.dotPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#4B5563]">
                    {shotStats.singlesTwos} rotation hits
                  </p>
                </div>
              </div>

              {shotStats.topZones.length > 0 && (
                <div className="mt-5 space-y-3">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Top Scoring Zones
                  </p>
                  {shotStats.topZones.map(([zone, runs]) => (
                    <div key={zone} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#111827]">{zone}</span>
                        <span className="font-mono font-semibold text-[#0F5132] tabular-nums">
                          {runs} runs
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEAE3]">
                        <div
                          className="h-full rounded-full bg-[#0F5132]"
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
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0F5132]"
            >
              Open Full Analytics <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 5. QUIET FEATURE DIRECTORY */}
      <section className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-4 sm:px-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Activity, title: 'Ball-by-Ball & Audio', desc: 'Follow every delivery with highlights or full-match commentary.', action: 'Open feed', view: 'centre' },
            { icon: Target, title: 'Over Predictions', desc: 'Pick the runs bucket before each over begins and climb the board.', action: 'Predict now', view: 'centre' },
            { icon: BarChart3, title: 'Match Analytics', desc: 'Run-rate worm, over-by-over Manhattan chart, and phase splits.', action: 'View charts', view: 'analytics' },
            { icon: Users, title: 'Fantasy XI & Exchange', desc: 'Build a matchday XI and explore live match-winner markets.', action: 'Open Fantasy XI', view: 'fantasy' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onEnterView(item.view, featuredMatch?.id)}
                className="group flex flex-col justify-between rounded-xl border border-[#E2E0D8] bg-white p-5 text-left transition hover:border-[#0F5132]/60"
              >
                <div>
                  <Icon className="h-4 w-4 text-[#0F5132]" />
                  <h3 className="mt-3 text-sm font-bold text-[#111827]">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">{item.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#0F5132]">
                  {item.action} <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6. CLEAN EDITORIAL FOOTER */}
      <footer className="border-t border-[#E2E0D8] bg-white">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-8 px-4 py-10 sm:grid-cols-3 sm:px-8">
          <div>
            <BrandLogo size="sm" tone="light" />
            <p className="mt-2.5 max-w-xs text-xs leading-relaxed text-[#6B7280]">
              Live cricket scores, scorecards, shot charts, predictions, and fan chat.
            </p>
          </div>
          <div>
            <p className="text-xs font-bold text-[#111827]">Sections</p>
            <div className="mt-2.5 grid grid-cols-2 gap-y-2 text-xs text-[#4B5563]">
              <button type="button" onClick={() => onEnterView('centre', featuredMatch?.id)} className="text-left hover:text-[#0F5132]">Match Centre</button>
              <button type="button" onClick={() => onEnterView('squads', featuredMatch?.id)} className="text-left hover:text-[#0F5132]">Squads</button>
              <button type="button" onClick={() => onEnterView('analytics', featuredMatch?.id)} className="text-left hover:text-[#0F5132]">Analytics</button>
              <button type="button" onClick={() => onEnterView('players')} className="text-left hover:text-[#0F5132]">Players</button>
              <button type="button" onClick={() => onEnterView('fantasy', featuredMatch?.id)} className="text-left hover:text-[#0F5132]">Fantasy XI</button>
              <button type="button" onClick={() => onEnterView('exchange', featuredMatch?.id)} className="text-left hover:text-[#0F5132]">Exchange</button>
            </div>
          </div>
          <div>
            <p className="text-xs font-bold text-[#111827]">Data Sources</p>
            <p className="mt-2.5 text-xs leading-relaxed text-[#6B7280]">
              Ball-by-ball archives from Cricsheet, live score summaries via ESPNcricinfo,
              and optional cached CricAPI fixtures.
            </p>
            <div className="mt-3 flex items-center gap-2 text-xs text-[#4B5563]">
              <MessageSquare className="h-3.5 w-3.5 text-[#0F5132]" />
              <span>Finished matches stay read-only.</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
