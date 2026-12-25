'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, Check, Crown, ShieldCheck, Trophy, Users, Wand2 } from 'lucide-react';
import {
  apiRequest,
  type AuthUser,
  type FantasyPlayerDto,
  type FantasyTeamDto,
  type MatchMvpRow,
  type MatchSummaryDto,
} from '@/lib/api';
import { SpotlightCard } from './SpotlightCard';

interface FantasyPanelProps {
  match: MatchSummaryDto;
  user: AuthUser | null;
  token: string | null;
  refreshSignal: number;
  onRequireAuth: () => void;
  onSelectPlayer: (name: string) => void;
}

type RoleFilter = 'ALL' | 'BAT' | 'BOWL' | 'AR' | 'WK';

export function FantasyPanel({
  match,
  user,
  token,
  refreshSignal,
  onRequireAuth,
  onSelectPlayer,
}: FantasyPanelProps) {
  const [pool, setPool] = useState<FantasyPlayerDto[]>([]);
  const [mvp, setMvp] = useState<MatchMvpRow[]>([]);
  const [leaderboard, setLeaderboard] = useState<FantasyTeamDto[]>([]);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');

  const [selected, setSelected] = useState<string[]>([]);
  const [captain, setCaptain] = useState<string>('');
  const [viceCaptain, setViceCaptain] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadFantasy = useCallback(async () => {
    try {
      const res = await apiRequest<{
        pool: FantasyPlayerDto[];
        mvpLeaderboard: MatchMvpRow[];
        myTeam: FantasyTeamDto | null;
        leaderboard: FantasyTeamDto[];
      }>(`/api/fantasy/${match.id}`, { token });

      setPool(res.pool);
      setMvp(res.mvpLeaderboard);
      setLeaderboard(res.leaderboard);
      if (res.myTeam) {
        setSelected(res.myTeam.players);
        setCaptain(res.myTeam.captain);
        setViceCaptain(res.myTeam.viceCaptain);
      }
    } catch {
      // Ignore transient load error
    }
  }, [match.id, token]);

  useEffect(() => {
    setSelected([]);
    setCaptain('');
    setViceCaptain('');
    setFeedback(null);
    void loadFantasy();
  }, [loadFantasy]);

  useEffect(() => {
    if (refreshSignal > 0) {
      void loadFantasy();
    }
  }, [loadFantasy, refreshSignal]);

  const targetCount = Math.min(11, pool.length);

  const byName = useMemo(() => new Map(pool.map((p) => [p.name, p])), [pool]);

  const creditsUsed = Number(
    selected.reduce((s, n) => s + (byName.get(n)?.credits || 0), 0).toFixed(1)
  );
  const creditsLeft = Number((100 - creditsUsed).toFixed(1));

  const liveSelectedPoints = useMemo(() => {
    let sum = 0;
    for (const n of selected) {
      const pts = byName.get(n)?.livePoints || 0;
      const mult = n === captain ? 2 : n === viceCaptain ? 1.5 : 1;
      sum += pts * mult;
    }
    return Number(sum.toFixed(1));
  }, [byName, captain, selected, viceCaptain]);

  function togglePlayer(p: FantasyPlayerDto) {
    setFeedback(null);
    setSelected((prev) => {
      if (prev.includes(p.name)) {
        const next = prev.filter((n) => n !== p.name);
        if (captain === p.name) setCaptain(next[0] || '');
        if (viceCaptain === p.name) setViceCaptain(next[1] || '');
        return next;
      }
      if (prev.length >= targetCount) return prev;
      const next = [...prev, p.name];
      if (!captain) setCaptain(p.name);
      else if (!viceCaptain && p.name !== captain) setViceCaptain(p.name);
      return next;
    });
  }

  function autoPickBalanced() {
    if (pool.length === 0) return;
    // Pick mix across Team A + Team B under 100 credits
    const teamA = pool.filter((p) => p.team === match.teamA).sort((a, b) => a.credits - b.credits);
    const teamB = pool.filter((p) => p.team === match.teamB).sort((a, b) => a.credits - b.credits);
    const picked: FantasyPlayerDto[] = [];
    let budget = 100;
    let i = 0;
    while (picked.length < targetCount && (i < teamA.length || i < teamB.length)) {
      const candA = teamA[i];
      if (candA && picked.length < targetCount && budget >= candA.credits) {
        picked.push(candA);
        budget -= candA.credits;
      }
      const candB = teamB[i];
      if (candB && picked.length < targetCount && budget >= candB.credits) {
        picked.push(candB);
        budget -= candB.credits;
      }
      i += 1;
    }
    const sortedByImpact = [...picked].sort((a, b) => b.livePoints - a.livePoints || b.credits - a.credits);
    setSelected(picked.map((p) => p.name));
    setCaptain(sortedByImpact[0]?.name || '');
    setViceCaptain(sortedByImpact[1]?.name || sortedByImpact[0]?.name || '');
    setFeedback(null);
  }

  async function handleSaveTeam() {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ team: FantasyTeamDto; leaderboard: FantasyTeamDto[] }>(
        `/api/fantasy/${match.id}/team`,
        {
          method: 'POST',
          token,
          body: { players: selected, captain, viceCaptain },
        }
      );
      setLeaderboard(res.leaderboard);
      setFeedback({
        kind: 'ok',
        text: `Fantasy XI locked! Live score: ${res.team.totalPoints} pts.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save Fantasy XI',
      });
    } finally {
      setSaving(false);
    }
  }

  const filteredPool = pool.filter((p) => roleFilter === 'ALL' || p.role === roleFilter);

  return (
    <div className="space-y-5">
      {/* Header Budget & Progress Bar */}
      <SpotlightCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-boundary" />
              <h2 className="font-display text-xl font-bold uppercase tracking-wider text-white">
                Dream11 / My11Circle Fantasy XI
              </h2>
              <span className="rounded-full border border-floodlight/35 bg-floodlight/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-floodlight">
                100 CREDIT CAP · C 2x · VC 1.5x
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Draft your XI from real match squads. Points update live on every run, boundary, wicket, and catch!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-tile border border-white/10 bg-obsidian/80 px-3 py-1.5 text-center">
              <p className="font-mono text-[9px] uppercase text-slate-400">Players</p>
              <p className="font-display text-xl font-bold text-white tabular-nums">
                {selected.length}/{targetCount}
              </p>
            </div>
            <div
              className={`rounded-tile border px-3 py-1.5 text-center ${
                creditsLeft < 0
                  ? 'border-wicket bg-wicket/15 text-red-200'
                  : 'border-floodlight/35 bg-floodlight/10 text-floodlight'
              }`}
            >
              <p className="font-mono text-[9px] uppercase text-slate-300">Credits Left</p>
              <p className="font-display text-xl font-bold tabular-nums">{creditsLeft}</p>
            </div>
            <div className="rounded-tile border border-boundary/35 bg-boundary/10 px-3 py-1.5 text-center">
              <p className="font-mono text-[9px] uppercase text-amber-200">XI Live Pts</p>
              <p className="font-display text-xl font-bold text-boundary tabular-nums">
                {liveSelectedPoints}
              </p>
            </div>
            <button
              type="button"
              onClick={autoPickBalanced}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-white hover:border-floodlight/50 hover:text-floodlight"
            >
              <Wand2 className="h-3.5 w-3.5" /> Auto-Pick XI
            </button>
          </div>
        </div>
      </SpotlightCard>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left 7 Cols: Squad Selector */}
        <SpotlightCard className="p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
              Select {targetCount} Players ({match.teamA} &amp; {match.teamB})
            </h3>
            <div className="flex gap-1 rounded-full border border-white/10 bg-obsidian/80 p-0.5">
              {(['ALL', 'BAT', 'BOWL', 'AR', 'WK'] as RoleFilter[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold transition ${
                    roleFilter === r ? 'bg-floodlight text-void' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {pool.length === 0 ? (
            <p className="rounded-tile border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">
              No player squad recorded for this RSS summary feed. Pick a full Cricsheet match or
              Live Sim (2.5s) to build your Fantasy XI.
            </p>
          ) : (
            <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
              {filteredPool.map((p) => {
                const isPicked = selected.includes(p.name);
                return (
                  <div
                    key={p.name}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-tile border p-2.5 transition ${
                      isPicked
                        ? 'border-floodlight/60 bg-floodlight/[0.1]'
                        : 'border-white/[0.07] bg-obsidian/75 hover:border-white/20'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-telemetry">
                          {p.role}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectPlayer(p.name)}
                          className="truncate text-xs font-bold text-white hover:text-floodlight hover:underline"
                        >
                          {p.name}
                        </button>
                        <span className="font-mono text-[10px] text-slate-400">{p.team}</span>
                      </div>
                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                        {p.breakdown} · Live Pts:{' '}
                        <span className="font-bold text-floodlight">{p.livePoints}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {isPicked && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => setCaptain(p.name)}
                            className={`rounded-md border px-2 py-1 font-mono text-[10px] font-bold ${
                              captain === p.name
                                ? 'border-boundary bg-boundary text-void'
                                : 'border-white/15 text-slate-300'
                            }`}
                          >
                            C (2x)
                          </button>
                          <button
                            type="button"
                            onClick={() => setViceCaptain(p.name)}
                            className={`rounded-md border px-2 py-1 font-mono text-[10px] font-bold ${
                              viceCaptain === p.name
                                ? 'border-telemetry bg-telemetry text-void'
                                : 'border-white/15 text-slate-300'
                            }`}
                          >
                            VC (1.5x)
                          </button>
                        </div>
                      )}

                      <span className="w-10 text-right font-mono text-xs font-bold text-boundary">
                        {p.credits}cr
                      </span>

                      <button
                        type="button"
                        onClick={() => togglePlayer(p)}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs font-bold transition ${
                          isPicked
                            ? 'border-floodlight bg-floodlight text-void'
                            : 'border-white/15 bg-white/[0.05] text-white hover:border-floodlight/60'
                        }`}
                      >
                        {isPicked ? <Check className="h-3.5 w-3.5" /> : '+'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {pool.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-300">
                  C: <strong className="text-boundary">{captain || 'Pick'}</strong> · VC:{' '}
                  <strong className="text-telemetry">{viceCaptain || 'Pick'}</strong>
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveTeam()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-floodlight px-4 py-2 text-xs font-bold text-void transition hover:brightness-110 disabled:opacity-45"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {saving ? 'Saving…' : 'Save Fantasy XI'}
                </button>
              </div>
              {feedback && (
                <p
                  className={`text-xs ${
                    feedback.kind === 'ok' ? 'text-floodlight' : 'text-wicket'
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>
          )}
        </SpotlightCard>

        {/* Right 5 Cols: Live Contest Leaderboard + Match MVP Impact */}
        <div className="space-y-5 lg:col-span-5">
          <SpotlightCard className="p-4">
            <div className="mb-3 flex items-center gap-2">
              <Trophy className="h-4 w-4 text-boundary" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Fantasy Contest Leaderboard ({leaderboard.length})
              </h3>
            </div>
            {leaderboard.length === 0 ? (
              <p className="text-xs text-slate-400">
                No teams entered yet. Pick your {targetCount} players &amp; lock in to lead the
                contest!
              </p>
            ) : (
              <div className="space-y-2">
                {leaderboard.map((row, idx) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between rounded-tile border border-white/[0.07] bg-obsidian/80 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-white">
                        <span className="mr-1.5 font-mono text-boundary">#{idx + 1}</span>
                        {row.userName}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        C: {row.captain} · VC: {row.viceCaptain} · {row.totalCredits}cr
                      </p>
                    </div>
                    <span className="font-display text-xl font-bold text-floodlight tabular-nums">
                      {row.totalPoints} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SpotlightCard>

          <SpotlightCard className="p-4">
            <div className="mb-3 flex items-center gap-2">
              <Award className="h-4 w-4 text-telemetry" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Match MVP Impact Index (ESPNCricinfo Style)
              </h3>
            </div>
            {mvp.length === 0 ? (
              <p className="text-xs text-slate-400">Waiting for ball-by-ball player actions.</p>
            ) : (
              <div className="space-y-2">
                {mvp.slice(0, 8).map((row, idx) => (
                  <button
                    key={row.name}
                    type="button"
                    onClick={() => onSelectPlayer(row.name)}
                    className="flex w-full items-center justify-between rounded-tile border border-white/[0.06] bg-obsidian/75 px-3 py-2 text-left text-xs transition hover:border-floodlight/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white">
                        <span className="mr-1.5 font-mono text-[10px] text-slate-500">
                          #{idx + 1}
                        </span>
                        {row.name}
                        <span className="ml-1.5 text-[10px] text-slate-400">({row.team})</span>
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">{row.summary}</p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-telemetry tabular-nums">
                      {row.impactScore}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </SpotlightCard>
        </div>
      </div>
    </div>
  );
}
