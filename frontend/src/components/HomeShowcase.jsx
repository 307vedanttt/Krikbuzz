'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Headphones,
  Target,
  Users,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { HawkEye3DWagonWheel } from './HawkEye3DWagonWheel';
import { BrandLogo } from './BrandLogo';
import { formatVenue, getPlayerInitials } from '@/lib/teamMeta';

function splitTeams(title = '') {
  const parts = title.split(/\s+vs\s+/i);
  if (parts.length >= 2) {
    return [parts[0].trim(), parts[1].trim()];
  }
  return [title, ''];
}

function teamCode(name = '') {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'TM';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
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

  const topBatters = (leaders?.topRunScorers || []).slice(0, 5);
  const topBowlers = (leaders?.topWicketTakers || []).slice(0, 5);
  const tickerMatches = cleanMatches.slice(0, 8);
  const [fTeamA, fTeamB] = splitTeams(featuredMatch?.title || '');

  return (
    <div ref={rootRef} className="w-full overflow-x-clip bg-[#F4F5F6] text-[#111827]">
      {/* 0. CRISP WHITE LIVE SCORE STRIP (ESPNcricinfo / Cricbuzz style) */}
      <div className="w-full border-b border-[#E2E5E9] bg-white">
        <div className="no-scrollbar mx-auto flex w-full max-w-[1440px] items-center gap-2 overflow-x-auto px-4 py-2 sm:px-6">
          <span className="shrink-0 pr-2 text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Matches
          </span>
          {hasDemoSim && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="inline-flex shrink-0 items-center gap-2 rounded border border-[#007A53]/30 bg-[#007A53]/[0.06] px-2.5 py-1 text-xs font-semibold text-[#007A53] transition hover:border-[#007A53]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#D92D20]" />
              <span>CSK vs MI · Live Sim</span>
            </button>
          )}
          {tickerMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onEnterView('centre', m.id)}
              className="inline-flex shrink-0 items-center gap-2 rounded border border-[#E2E5E9] bg-[#F9FAFB] px-2.5 py-1 text-xs text-[#111827] transition hover:border-[#9CA3AF] hover:bg-white"
            >
              <span
                className={`text-[10px] font-bold uppercase ${
                  m.status === 'active' ? 'text-[#D92D20]' : 'text-[#5B6472]'
                }`}
              >
                {m.status === 'active' ? 'Live' : m.status === 'completed' ? 'Final' : 'Next'}
              </span>
              <span className="max-w-[180px] truncate font-medium">{m.title}</span>
              {m.status !== 'upcoming' && (
                <span className="font-mono text-[11px] font-bold text-[#111827] tabular-nums">
                  {m.runs}/{m.wickets}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 1. CLEAN PHOTOGRAPHIC HERO BANNER */}
      <section className="relative flex min-h-[54vh] w-full flex-col justify-end overflow-hidden bg-[#111827]">
        <div className="absolute inset-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/stadium-hero-real.jpg"
            alt="Cricket stadium under floodlights"
            className="h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B1220]/88 via-[#0B1220]/55 to-[#0B1220]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1220]/80 via-transparent to-transparent" />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-col justify-between gap-8 px-4 py-12 sm:px-6 lg:flex-row lg:items-end">
          <div className="max-w-[540px]">
            <h1 className="text-4xl font-bold leading-[1.06] tracking-[-0.025em] text-white sm:text-5xl">
              Live cricket scores, commentary, and match stats.
            </h1>

            <p className="mt-4 max-w-[460px] text-[15px] leading-relaxed text-slate-200">
              Ball-by-ball updates, full scorecards, shot charts, over predictions,
              and fan chat in one clean workspace.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onEnterView('centre', featuredMatch?.id)}
                className="inline-flex items-center gap-2 rounded-md bg-[#007A53] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#006243]"
              >
                Open Match Centre <ArrowUpRight className="h-4 w-4" />
              </button>

              {hasDemoSim && (
                <button
                  type="button"
                  onClick={() => onEnterView('centre', 'demo')}
                  className="inline-flex items-center gap-2 rounded-md bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] transition hover:bg-[#F3F4F6]"
                >
                  Watch Live Sim
                </button>
              )}

              {featuredMatch && featuredMatch.lastSeq > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenHighlightsAudio(featuredMatch.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/30 bg-black/25 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/15"
                >
                  <Headphones className="h-4 w-4" /> Audio Highlights
                </button>
              )}
            </div>
          </div>

          {/* Solid White Featured Scorecard Card */}
          {featuredMatch && (
            <button
              type="button"
              onClick={() => onEnterView('centre', featuredMatch.id)}
              className="group w-full max-w-[380px] rounded-lg border border-[#E2E5E9] bg-white p-5 text-left shadow-sm transition hover:border-[#007A53]"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide">
                <span className={featuredMatch.status === 'active' ? 'text-[#D92D20]' : 'text-[#5B6472]'}>
                  {featuredMatch.status === 'active' ? '● Live' : 'Final'} · {featuredMatch.format}
                </span>
                <span className="inline-flex items-center gap-1 text-[#007A53]">
                  Scorecard <ArrowRight className="h-3 w-3" />
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#111827]">
                  <span className="flex h-7 w-7 items-center justify-center rounded bg-[#F3F4F6] font-mono text-[10px] font-bold text-[#111827]">
                    {teamCode(fTeamA)}
                  </span>
                  <span className="truncate">{featuredMatch.title}</span>
                </span>
                {fTeamB && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#F3F4F6] font-mono text-[10px] font-bold text-[#374151]">
                    {teamCode(fTeamB)}
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-baseline justify-between gap-3">
                <p className="font-display text-4xl font-bold leading-none text-[#111827] tabular-nums">
                  {featuredMatch.runs}/{featuredMatch.wickets}
                </p>
                <p className="font-mono text-xs text-[#5B6472] tabular-nums">
                  {featuredMatch.overs !== 'Live' ? `${featuredMatch.overs} ov · ` : ''}
                  CRR {featuredMatch.runRate}
                </p>
              </div>

              {featuredMatch.outcomeText && (
                <p className="mt-3 truncate border-t border-[#E5E7EB] pt-2.5 text-xs font-medium text-[#374151]">
                  {featuredMatch.outcomeText}
                </p>
              )}
            </button>
          )}
        </div>
      </section>

      {/* 2. MATCHES GRID — CLEAN WHITE CARDS, HAIRLINE BORDERS */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-10 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
              Live &amp; Recent Matches
            </h2>
            <p className="mt-0.5 text-sm text-[#5B6472]">
              Select any fixture for the full scorecard, shot chart, and commentary.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-md border border-[#E2E5E9] bg-white p-1">
            {[
              { id: 'all', label: 'All' },
              { id: 'live', label: 'Live' },
              { id: 'final', label: 'Results' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMatchFilter(tab.id)}
                className={`rounded px-3 py-1 text-xs font-semibold transition ${
                  matchFilter === tab.id
                    ? 'bg-[#007A53] text-white'
                    : 'text-[#5B6472] hover:bg-[#F3F4F6] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {showDemoCard && (
            <button
              type="button"
              onClick={() => onEnterView('centre', 'demo')}
              className="group flex flex-col justify-between rounded-lg border border-[#007A53]/35 bg-white p-4 text-left shadow-sm transition hover:border-[#007A53]"
            >
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide">
                  <span className="inline-flex items-center gap-1.5 text-[#D92D20]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D92D20]" />
                    Live Sim · T20
                  </span>
                  <span className="font-mono text-[10px] font-medium text-[#5B6472]">
                    Every 2.5s
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#007A53]/10 font-mono text-[10px] font-bold text-[#007A53]">
                    CSK
                  </span>
                  <p className="text-sm font-semibold text-[#111827] group-hover:text-[#007A53]">
                    Chennai Titans vs Mumbai Strikers
                  </p>
                  <span className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#F3F4F6] font-mono text-[10px] font-bold text-[#374151]">
                    MI
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#E5E7EB] pt-2.5 text-xs font-medium text-[#5B6472]">
                <span>Always-on demo match</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#007A53]">
                  Watch <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </button>
          )}

          {filteredMatches.map((m) => {
            const [tA, tB] = splitTeams(m.title);
            const isLive = m.status === 'active';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onEnterView('centre', m.id)}
                className="group flex flex-col justify-between rounded-lg border border-[#E2E5E9] bg-white p-4 text-left shadow-sm transition hover:border-[#9CA3AF]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide">
                    <span className={isLive ? 'text-[#D92D20]' : 'text-[#5B6472]'}>
                      {isLive ? '● Live' : m.status === 'completed' ? 'Final' : 'Upcoming'} · {m.format}
                    </span>
                    {m.matchDate && (
                      <span className="font-mono text-[10px] font-normal text-[#6B7280]">
                        {m.matchDate}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#F3F4F6] font-mono text-[10px] font-bold text-[#111827]">
                      {teamCode(tA)}
                    </span>
                    <p className="line-clamp-1 text-sm font-semibold text-[#111827] group-hover:text-[#007A53]">
                      {m.title}
                    </p>
                    {tB && (
                      <span className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#F3F4F6] font-mono text-[10px] font-bold text-[#374151]">
                        {teamCode(tB)}
                      </span>
                    )}
                  </div>

                  {m.status !== 'upcoming' && (
                    <div className="mt-3 flex items-baseline justify-between">
                      <p className="font-display text-3xl font-bold leading-none text-[#111827] tabular-nums">
                        {m.runs}/{m.wickets}{' '}
                        {m.overs !== 'Live' && (
                          <span className="font-mono text-xs font-normal text-[#5B6472]">
                            ({m.overs} ov)
                          </span>
                        )}
                      </p>
                      {m.runRate && m.runRate !== '—' && m.overs !== 'Live' && (
                        <span className="font-mono text-[11px] font-medium text-[#5B6472] tabular-nums">
                          CRR {m.runRate}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-2.5 text-xs text-[#5B6472]">
                  <span className="truncate">
                    {m.overs === 'Live'
                      ? 'Live summary updating every 10s'
                      : m.outcomeText || (m.venue ? formatVenue(m.venue) : 'View match details')}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF] transition group-hover:translate-x-0.5 group-hover:text-[#007A53]" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. TOP RUN SCORERS & WICKET TAKERS — CLEAN EDITORIAL LEDGER TABLES */}
      {(topBatters.length > 0 || topBowlers.length > 0) && (
        <section className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
                Season Leaders
              </h2>
              <p className="mt-0.5 text-sm text-[#5B6472]">
                Recorded batting and bowling leaders across {leaders?.totalIndexed ?? 607} indexed players.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterView('players')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#007A53] hover:underline"
            >
              View full player directory <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Top Batters */}
            <div className="overflow-hidden rounded-lg border border-[#E2E5E9] bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#111827]">
                  Most Runs
                </span>
                <span className="font-mono text-[10px] font-semibold text-[#5B6472]">
                  RUNS · SR
                </span>
              </div>
              <div className="divide-y divide-[#F0F1F3]">
                {topBatters.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlayer(p.name)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#F9FAFB]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F3F4F6] font-mono text-[11px] font-bold text-[#374151]">
                        {getPlayerInitials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">{p.name}</p>
                        <p className="truncate text-[11px] text-[#5B6472]">
                          {p.teams?.[0] || 'XI'} · {p.matches} mat · HS {p.highScore}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-2xl font-bold leading-none text-[#111827] tabular-nums">
                        {p.runs}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-[#5B6472] tabular-nums">
                        SR {p.strikeRate}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Top Bowlers */}
            <div className="overflow-hidden rounded-lg border border-[#E2E5E9] bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#111827]">
                  Most Wickets
                </span>
                <span className="font-mono text-[10px] font-semibold text-[#5B6472]">
                  WKTS · ECON
                </span>
              </div>
              <div className="divide-y divide-[#F0F1F3]">
                {topBowlers.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlayer(p.name)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#F9FAFB]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#007A53]/10 font-mono text-[11px] font-bold text-[#007A53]">
                        {getPlayerInitials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">{p.name}</p>
                        <p className="truncate text-[11px] text-[#5B6472]">
                          {p.teams?.[0] || 'XI'} · {p.matches} mat · {p.oversBowled} ov
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-2xl font-bold leading-none text-[#007A53] tabular-nums">
                        {p.wickets}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-[#5B6472] tabular-nums">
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

      {/* 4. WAGON WHEEL STAGE */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6">
        <div className="grid grid-cols-1 gap-6 rounded-lg border border-[#E2E5E9] bg-white p-5 shadow-sm sm:p-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[#111827] sm:text-xl">
                  Wagon Wheel
                </h2>
                <p className="mt-0.5 text-xs text-[#5B6472]">
                  Drag to orbit the pitch and filter by scoring outcome.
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
                    className={`rounded border px-2.5 py-1 text-xs font-semibold transition ${
                      shotFilter === f.id
                        ? 'border-[#111827] bg-[#111827] text-white'
                        : 'border-[#E2E5E9] bg-white text-[#374151] hover:border-[#9CA3AF]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-lg bg-[#0E0F12] p-3">
              <HawkEye3DWagonWheel
                balls={previewBalls}
                activeZone={null}
                shotFilter={shotFilter}
              />
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 border-t border-[#E5E7EB] pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
                Shot Breakdown
              </p>
              <h3 className="mt-1 text-base font-bold text-[#111827]">
                {hasDemoSim ? 'Live Sim · Recent 72 Balls' : featuredMatch?.title || 'Match Shots'}
              </h3>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-md border border-[#E2E5E9] bg-[#F9FAFB] p-3">
                  <p className="text-[11px] font-medium text-[#5B6472]">Boundaries</p>
                  <p className="mt-1 font-display text-3xl font-bold text-[#111827] tabular-nums">
                    {shotStats.bndPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#5B6472]">
                    {shotStats.fours} fours · {shotStats.sixes} sixes
                  </p>
                </div>
                <div className="rounded-md border border-[#E2E5E9] bg-[#F9FAFB] p-3">
                  <p className="text-[11px] font-medium text-[#5B6472]">Dot Balls</p>
                  <p className="mt-1 font-display text-3xl font-bold text-[#111827] tabular-nums">
                    {shotStats.dotPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#5B6472]">
                    {shotStats.singlesTwos} rotation hits
                  </p>
                </div>
              </div>

              {shotStats.topZones.length > 0 && (
                <div className="mt-5 space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
                    Top Scoring Zones
                  </p>
                  {shotStats.topZones.map(([zone, runs]) => (
                    <div key={zone} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#111827]">{zone}</span>
                        <span className="font-mono font-bold text-[#007A53] tabular-nums">
                          {runs} runs
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                        <div
                          className="h-full rounded-full bg-[#007A53]"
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
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#E2E5E9] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] transition hover:border-[#007A53] hover:text-[#007A53]"
            >
              Open Full Match Analytics <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 5. QUICK NAVIGATION CARDS */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Activity, title: 'Ball-by-Ball & Audio', desc: 'Follow every delivery live with highlights or full-match audio commentary.', action: 'Open feed', view: 'centre' },
            { icon: Target, title: 'Over Predictions', desc: 'Pick the runs range before an over begins and track the live leaderboard.', action: 'Predict now', view: 'centre' },
            { icon: BarChart3, title: 'Match Analytics', desc: 'Run-rate worm, over-by-over Manhattan chart, and phase splits.', action: 'View charts', view: 'analytics' },
            { icon: Users, title: 'Squads & Fantasy XI', desc: 'Explore playing XIs, player career logs, and matchday squads.', action: 'Open Fantasy XI', view: 'fantasy' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onEnterView(item.view, featuredMatch?.id)}
                className="group flex flex-col justify-between rounded-lg border border-[#E2E5E9] bg-white p-5 text-left shadow-sm transition hover:border-[#007A53]"
              >
                <div>
                  <Icon className="h-4 w-4 text-[#007A53]" />
                  <h3 className="mt-3 text-sm font-bold text-[#111827]">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5B6472]">{item.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#007A53]">
                  {item.action} <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6. CLEAN EDITORIAL FOOTER */}
      <footer className="mt-10 border-t border-[#E2E5E9] bg-white">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-8 px-4 py-10 sm:grid-cols-3 sm:px-6">
          <div>
            <BrandLogo size="sm" tone="light" />
            <p className="mt-2.5 max-w-xs text-xs leading-relaxed text-[#5B6472]">
              Live cricket scores, scorecards, shot charts, predictions, and fan chat.
            </p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#111827]">Sections</p>
            <div className="mt-2.5 grid grid-cols-2 gap-y-2 text-xs text-[#5B6472]">
              <button type="button" onClick={() => onEnterView('centre', featuredMatch?.id)} className="text-left hover:text-[#007A53]">Match Centre</button>
              <button type="button" onClick={() => onEnterView('squads', featuredMatch?.id)} className="text-left hover:text-[#007A53]">Squads</button>
              <button type="button" onClick={() => onEnterView('analytics', featuredMatch?.id)} className="text-left hover:text-[#007A53]">Analytics</button>
              <button type="button" onClick={() => onEnterView('players')} className="text-left hover:text-[#007A53]">Players</button>
              <button type="button" onClick={() => onEnterView('fantasy', featuredMatch?.id)} className="text-left hover:text-[#007A53]">Fantasy XI</button>
              <button type="button" onClick={() => onEnterView('exchange', featuredMatch?.id)} className="text-left hover:text-[#007A53]">Exchange</button>
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#111827]">Data Sources</p>
            <p className="mt-2.5 text-xs leading-relaxed text-[#5B6472]">
              Ball-by-ball archives from Cricsheet, live score summaries via ESPNcricinfo,
              and optional cached CricAPI fixtures.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
