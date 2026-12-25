'use client';

import { useEffect, useState } from 'react';
import { Award, Calendar, Search, User, X } from 'lucide-react';
import { apiRequest, type PlayerProfileDto, type PlayerSearchHit } from '@/lib/api';

interface PlayerModalProps {
  playerName: string | null;
  open: boolean;
  onClose: () => void;
  onSelectPlayer: (name: string) => void;
}

export function PlayerModal({
  playerName,
  open,
  onClose,
  onSelectPlayer,
}: PlayerModalProps) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlayerSearchHit[]>([]);
  const [profile, setProfile] = useState<PlayerProfileDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    async function loadList() {
      try {
        const res = await apiRequest<{ players: PlayerSearchHit[] }>(
          `/api/players?q=${encodeURIComponent(query.trim())}`
        );
        if (active) setHits(res.players);
      } catch {
        // Ignore search error
      }
    }
    void loadList();
    return () => {
      active = false;
    };
  }, [open, query]);

  useEffect(() => {
    if (!open || !playerName) {
      setProfile(null);
      setError(null);
      return;
    }
    const targetName = playerName;
    let active = true;
    async function loadProfile() {
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<{ player: PlayerProfileDto }>(
          `/api/players/${encodeURIComponent(targetName)}`
        );
        if (active) setProfile(res.player);
      } catch (err) {
        if (active) {
          setProfile(null);
          setError(
            err instanceof Error ? err.message : 'No previous match records found for this player.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProfile();
    return () => {
      active = false;
    };
  }, [open, playerName]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Player Career and Previous Match Stats"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div className="bento-surface flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-bento shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <User className="h-5 w-5 text-floodlight" />
            <h2 className="font-display text-xl font-bold uppercase tracking-wider text-white">
              {profile ? profile.name : playerName || 'Player Career & Match History'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="border-b border-white/10 bg-obsidian/50 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              id="player-search-input"
              name="playerQuery"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any real indexed player (e.g. NA McSweeney, Asif Ali, Imran Khan)…"
              className="w-full rounded-xl border border-white/15 bg-obsidian py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-floodlight focus:outline-none"
            />
          </div>
          {hits.length > 0 && (
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
              {hits.slice(0, 10).map((h) => (
                <button
                  key={h.name}
                  type="button"
                  onClick={() => onSelectPlayer(h.name)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                    playerName === h.name
                      ? 'border-floodlight bg-floodlight/15 font-semibold text-floodlight'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/30'
                  }`}
                >
                  {h.name}{' '}
                  <span className="font-mono text-[10px] text-slate-400">
                    ({h.runs}r · {h.wickets}w)
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-xl bg-white/5" />
              <div className="h-40 animate-pulse rounded-xl bg-white/5" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-white/10 bg-obsidian/70 p-4 text-xs text-slate-300">
              <p className="font-semibold text-amber-300">{error}</p>
              <p className="mt-1 text-slate-400">
                Try picking one of the indexed players above, or reconnect a fresh `CRICAPI_KEY`
                once daily quota resets to fetch full career profiles.
              </p>
            </div>
          ) : profile ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {profile.teams.map((t) => (
                    <span
                      key={t}
                      className="rounded-full border border-floodlight/30 bg-floodlight/10 px-2.5 py-0.5 font-medium text-floodlight"
                    >
                      {t}
                    </span>
                  ))}
                  {profile.battingStyle && (
                    <span className="text-slate-300">Bat: {profile.battingStyle}</span>
                  )}
                  {profile.bowlingStyle && (
                    <span className="text-slate-300">Bowl: {profile.bowlingStyle}</span>
                  )}
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
                  {profile.source}
                </span>
              </div>

              {/* Real Aggregated Stats */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[
                  { label: 'Matches', val: profile.summary.matches },
                  { label: 'Runs (HS)', val: `${profile.summary.runs} (${profile.summary.highestScore})` },
                  { label: 'Bat Avg / SR', val: `${profile.summary.average} / ${profile.summary.strikeRate}` },
                  { label: '4s / 6s', val: `${profile.summary.fours} / ${profile.summary.sixes}` },
                  { label: 'Wkts (Best)', val: `${profile.summary.wickets} (${profile.summary.bestBowling})` },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-white/10 bg-obsidian/70 p-2.5"
                  >
                    <div className="text-[10px] uppercase text-slate-400">{stat.label}</div>
                    <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                      {stat.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* Previous Match-by-Match Form */}
              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Calendar className="h-3.5 w-3.5 text-floodlight" />
                  Recorded Previous Matches ({profile.recentMatches.length})
                </h3>
                <div className="space-y-2">
                  {profile.recentMatches.map((m) => (
                    <div
                      key={m.matchId}
                      className="rounded-xl border border-white/10 bg-obsidian/70 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {m.title}{' '}
                          <span className="font-normal text-slate-400">({m.format})</span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">{m.date}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {m.eventName} · {m.venue}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px]">
                        {m.batting && (
                          <span className="text-floodlight">
                            Bat: {m.batting.runs}({m.batting.balls}) [{m.batting.fours}×4,{' '}
                            {m.batting.sixes}×6] · {m.batting.dismissal}
                          </span>
                        )}
                        {m.bowling && (
                          <span className="text-boundary">
                            Bowl: {m.bowling.overs}-{m.bowling.runsConceded}-{m.bowling.wickets}{' '}
                            (Econ {m.bowling.economy})
                          </span>
                        )}
                        {!m.batting && !m.bowling && (
                          <span className="text-slate-500">Playing XI ({m.team})</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {profile.careerStats.length > 0 && (
                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <Award className="h-3.5 w-3.5 text-boundary" />
                    Official Career Stats (CricketData API)
                  </h3>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {profile.careerStats.slice(0, 12).map((cs, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-white/10 bg-obsidian/70 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="uppercase text-slate-400">
                          {cs.matchtype} {cs.fn} {cs.stat}:
                        </span>{' '}
                        <strong className="font-mono text-white">{cs.value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-center text-xs text-slate-400">
              Select or search any player above to view their real previous match logs and stats.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
