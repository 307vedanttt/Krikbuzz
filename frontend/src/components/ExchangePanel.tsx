'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Coins,
  Flame,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import {
  apiRequest,
  type AuthUser,
  type BetLegSpec,
  type ExchangeBetDto,
  type ExchangeMarketsDto,
  type MatchSummaryDto,
} from '@/lib/api';
import { SpotlightCard } from './SpotlightCard';

interface ExchangePanelProps {
  match: MatchSummaryDto;
  user: AuthUser | null;
  token: string | null;
  refreshSignal: number;
  onRequireAuth: () => void;
  onSwitchToDemo?: () => void;
  onStartReplay?: () => Promise<void>;
}

const STAKE_PRESETS = [100, 500, 1000, 2500];

export function ExchangePanel({
  match,
  user,
  token,
  refreshSignal,
  onRequireAuth,
  onSwitchToDemo,
  onStartReplay,
}: ExchangePanelProps) {
  const [markets, setMarkets] = useState<ExchangeMarketsDto | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [bets, setBets] = useState<ExchangeBetDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [comboMode, setComboMode] = useState(false);
  const [slipLegs, setSlipLegs] = useState<BetLegSpec[]>([]);
  const [stake, setStake] = useState<number>(500);
  const [submitting, setSubmitting] = useState(false);
  const [flashMsg, setFlashMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [oddsFlash, setOddsFlash] = useState<Record<string, 'up' | 'down'>>({});

  const prevWinnerRef = useRef<Record<string, number>>({});

  const fetchMarkets = useCallback(async () => {
    try {
      const res = await apiRequest<{
        markets: ExchangeMarketsDto;
        walletBalance: number | null;
        bets: ExchangeBetDto[];
      }>(`/api/exchange/${match.id}/markets`, { token });

      // Detect Back odds movement for brief flash highlights
      const nextFlash: Record<string, 'up' | 'down'> = {};
      for (const row of res.markets.matchWinner) {
        const prev = prevWinnerRef.current[row.team];
        if (prev !== undefined && prev !== row.backOdds) {
          nextFlash[row.team] = row.backOdds > prev ? 'up' : 'down';
        }
        prevWinnerRef.current[row.team] = row.backOdds;
      }
      if (Object.keys(nextFlash).length > 0) {
        setOddsFlash(nextFlash);
        setTimeout(() => setOddsFlash({}), 420);
      }

      setMarkets(res.markets);
      setBalance(res.walletBalance);
      setBets(res.bets);
    } catch {
      // Keep previous market state on transient errors
    } finally {
      setLoading(false);
    }
  }, [match.id, token]);

  useEffect(() => {
    setSlipLegs([]);
    setFlashMsg(null);
    setLoading(true);
    void fetchMarkets();
  }, [fetchMarkets]);

  useEffect(() => {
    if (refreshSignal > 0) {
      void fetchMarkets();
    }
  }, [fetchMarkets, refreshSignal]);

  function addLegToSlip(leg: BetLegSpec) {
    setFlashMsg(null);
    if (!comboMode) {
      setSlipLegs([leg]);
      return;
    }
    setSlipLegs((prev) => {
      const exists = prev.some((l) => l.selectionLabel === leg.selectionLabel);
      if (exists) return prev.filter((l) => l.selectionLabel !== leg.selectionLabel);
      if (prev.length >= 4) return [...prev.slice(1), leg];
      return [...prev, leg];
    });
  }

  const combinedOdds = Number(
    Math.min(
      50,
      Math.max(
        1.05,
        slipLegs.reduce((acc, l) => acc * l.odds, 1)
      )
    ).toFixed(2)
  );
  const singleSide = slipLegs.length === 1 ? slipLegs[0].side : 'combo';
  const liability =
    singleSide === 'lay' ? Math.max(10, Math.round(stake * (combinedOdds - 1))) : stake;
  const estPayout =
    singleSide === 'lay' ? liability + stake : Math.round(stake * combinedOdds);

  async function handlePlaceBet() {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    if (slipLegs.length === 0) return;

    setSubmitting(true);
    setFlashMsg(null);
    try {
      const res = await apiRequest<{ bet: ExchangeBetDto; balance: number }>(
        `/api/exchange/${match.id}/bets`,
        {
          method: 'POST',
          token,
          body: {
            marketType: slipLegs.length > 1 ? 'combo' : slipLegs[0].marketType,
            side: singleSide,
            stake,
            legs: slipLegs,
          },
        }
      );
      setBalance(res.balance);
      setBets((prev) => [res.bet, ...prev]);
      setSlipLegs([]);
      setFlashMsg({ kind: 'ok', text: `Order placed: ${res.bet.selectionLabel}` });
    } catch (err) {
      setFlashMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to place virtual bet',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCashout(betId: number) {
    if (!token) return;
    setSubmitting(true);
    setFlashMsg(null);
    try {
      const res = await apiRequest<{ bet: ExchangeBetDto; balance: number }>(
        `/api/exchange/bets/${betId}/cashout`,
        { method: 'POST', token }
      );
      setBalance(res.balance);
      setBets((prev) => prev.map((b) => (b.id === betId ? res.bet : b)));
      setFlashMsg({
        kind: 'ok',
        text: `Cashed out for ${res.bet.payout.toLocaleString()} KB Coins!`,
      });
    } catch (err) {
      setFlashMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Cashout unavailable',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetWallet() {
    if (!token) {
      onRequireAuth();
      return;
    }
    const res = await apiRequest<{ balance: number }>('/api/exchange/wallet/reset', {
      method: 'POST',
      token,
    });
    setBalance(res.balance);
    setFlashMsg({ kind: 'ok', text: 'Virtual Wallet reset to 10,000 KB Coins.' });
  }

  const openExposure = bets
    .filter((b) => b.status === 'open')
    .reduce((s, b) => s + b.liability, 0);

  return (
    <div className="space-y-5">
      {/* Top Virtual Exchange Wallet & Simulation Banner */}
      <SpotlightCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-boundary" />
              <h2 className="font-display text-xl font-bold uppercase tracking-wider text-white">
                CREX &amp; Parimatch Live Exchange
              </h2>
              <span className="rounded-full border border-telemetry/35 bg-telemetry/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-telemetry">
                VIRTUAL PLAY-MONEY · NO REAL MONEY
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {markets?.disclaimer || 'Back/Lay odds, Fast Markets, Session Over/Under & Same-Game Bet Builder.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user ? (
              <>
                <div className="rounded-tile border border-floodlight/35 bg-floodlight/10 px-3.5 py-1.5 text-right">
                  <p className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                    Available KB Coins
                  </p>
                  <p className="font-display text-xl font-bold text-floodlight tabular-nums">
                    {(balance ?? 10000).toLocaleString()}
                  </p>
                </div>
                <div className="rounded-tile border border-white/10 bg-obsidian/80 px-3 py-1.5 text-right">
                  <p className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                    In Play
                  </p>
                  <p className="font-display text-xl font-bold text-boundary tabular-nums">
                    {openExposure.toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleResetWallet()}
                  title="Reset virtual wallet back to 10,000 KB Coins"
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-floodlight/40 hover:text-floodlight"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Reset 10k
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onRequireAuth}
                className="rounded-full bg-floodlight px-4 py-2 text-xs font-bold text-void hover:brightness-110"
              >
                Sign In for 10,000 Free Coins
              </button>
            )}
          </div>
        </div>

        {match.status === 'completed' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-tile border border-boundary/40 bg-boundary/10 px-3.5 py-2.5 text-xs text-amber-100">
            <span className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-boundary" />
              This match has ended so live exchange orders are closed. Switch to an active live feed to trade &amp; auto-settle bets!
            </span>
            <div className="flex gap-2">
              {match.source === 'cricsheet' && onStartReplay && (
                <button
                  type="button"
                  onClick={() => void onStartReplay()}
                  className="inline-flex items-center gap-1 rounded-full bg-floodlight px-3 py-1 text-[11px] font-bold text-void hover:brightness-110"
                >
                  <Play className="h-3 w-3" /> Stream This Match Live
                </button>
              )}
              {onSwitchToDemo && (
                <button
                  type="button"
                  onClick={onSwitchToDemo}
                  className="inline-flex items-center gap-1 rounded-full border border-boundary/50 bg-boundary/20 px-3 py-1 text-[11px] font-bold text-boundary hover:bg-boundary/30"
                >
                  <Zap className="h-3 w-3" /> Open Live Sim (2.5s)
                </button>
              )}
            </div>
          </div>
        )}
      </SpotlightCard>

      {loading || !markets ? (
        <SpotlightCard className="h-64 animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left 8 Cols: Markets (Back/Lay, Fast Ball/Over, Session) */}
          <div className="space-y-5 lg:col-span-8">
            {/* Match Winner Back / Lay Exchange Grid */}
            <SpotlightCard className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-telemetry" />
                  <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                    Match Odds Exchange (Back vs Lay)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setComboMode((v) => !v);
                    setSlipLegs([]);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                    comboMode
                      ? 'border-boundary bg-boundary text-void shadow-[0_0_16px_-3px_rgba(245,158,11,0.65)]'
                      : 'border-white/15 bg-white/[0.04] text-slate-300 hover:border-boundary/50'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  {comboMode ? 'Bet Builder ON (Pick 2–4 Legs)' : 'Enable Bet Builder (Parlay)'}
                </button>
              </div>

              <div className="space-y-2.5">
                {markets.matchWinner.map((row) => {
                  const flash = oddsFlash[row.team];
                  return (
                    <div
                      key={row.team}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-tile border border-white/[0.08] bg-obsidian/75 p-3"
                    >
                      <div className="min-w-[160px] flex-1">
                        <p className="font-semibold text-white">{row.team}</p>
                        <p className="font-mono text-[11px] text-slate-400">
                          Implied Win Prob: <span className="text-floodlight">{row.winProb}%</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            addLegToSlip({
                              marketType: 'match_winner',
                              side: 'back',
                              selectionLabel: `${row.team} Win (Back)`,
                              odds: row.backOdds,
                              condition: { kind: 'team_win', team: row.team },
                            })
                          }
                          className={`min-w-[92px] rounded-xl border px-3 py-2 text-center transition ${
                            flash === 'up'
                              ? 'border-floodlight bg-floodlight/30'
                              : 'border-telemetry/50 bg-telemetry/20 hover:bg-telemetry/30'
                          }`}
                        >
                          <div className="font-mono text-[9px] font-bold uppercase text-telemetry">
                            BACK (YES)
                          </div>
                          <div className="font-display text-xl font-extrabold leading-tight text-white tabular-nums">
                            {row.backOdds.toFixed(2)}
                          </div>
                          <div className="font-mono text-[9px] text-slate-300">
                            {(row.backLiquidity / 1000).toFixed(1)}k liq
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            addLegToSlip({
                              marketType: 'match_winner',
                              side: 'lay',
                              selectionLabel: `${row.team} Lose (Lay)`,
                              odds: row.layOdds,
                              condition: { kind: 'team_win', team: row.team },
                            })
                          }
                          className={`min-w-[92px] rounded-xl border px-3 py-2 text-center transition ${
                            flash === 'down'
                              ? 'border-wicket bg-wicket/30'
                              : 'border-pink-400/50 bg-pink-500/20 hover:bg-pink-500/30'
                          }`}
                        >
                          <div className="font-mono text-[9px] font-bold uppercase text-pink-300">
                            LAY (NO)
                          </div>
                          <div className="font-display text-xl font-extrabold leading-tight text-white tabular-nums">
                            {row.layOdds.toFixed(2)}
                          </div>
                          <div className="font-mono text-[9px] text-slate-300">
                            {(row.layLiquidity / 1000).toFixed(1)}k liq
                          </div>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </SpotlightCard>

            {/* Parimatch / Stake Fast Markets: Next Ball & Current Over */}
            <SpotlightCard className="p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-boundary" />
                  <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                    Fast Markets (Instant Ball &amp; Over Settlement)
                  </h3>
                </div>
                <span className="font-mono text-[10px] text-floodlight">
                  Inn {markets.fastOver.innings} · Over {markets.fastOver.over}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {markets.fastBall.map((fb) => (
                  <button
                    key={fb.id}
                    type="button"
                    onClick={() =>
                      addLegToSlip({
                        marketType: 'fast_ball',
                        side: 'back',
                        selectionLabel: fb.label,
                        odds: fb.odds,
                        condition: { kind: fb.kind },
                      })
                    }
                    className="rounded-tile border border-white/10 bg-obsidian/80 p-3 text-left transition hover:border-floodlight/50 hover:bg-floodlight/[0.06]"
                  >
                    <p className="text-xs font-semibold text-slate-200">{fb.label}</p>
                    <p className="mt-1 font-display text-2xl font-bold text-floodlight tabular-nums">
                      {fb.odds.toFixed(2)}x
                    </p>
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() =>
                    addLegToSlip({
                      marketType: 'fast_over',
                      side: 'back',
                      selectionLabel: `Over ${markets.fastOver.over} Under ${markets.fastOver.line}`,
                      odds: markets.fastOver.underOdds,
                      condition: {
                        kind: 'over_under',
                        innings: markets.fastOver.innings,
                        targetOver: markets.fastOver.over,
                        line: markets.fastOver.line,
                      },
                    })
                  }
                  className="rounded-tile border border-pink-400/35 bg-pink-500/10 p-2.5 text-left hover:bg-pink-500/20"
                >
                  <p className="font-mono text-[10px] text-pink-300">NO · UNDER</p>
                  <p className="text-xs font-semibold text-white">
                    Ov {markets.fastOver.over} &lt; {markets.fastOver.line}
                  </p>
                  <p className="font-display text-lg font-bold text-white">
                    {markets.fastOver.underOdds.toFixed(2)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    addLegToSlip({
                      marketType: 'fast_over',
                      side: 'back',
                      selectionLabel: `Over ${markets.fastOver.over} Over ${markets.fastOver.line}`,
                      odds: markets.fastOver.overOdds,
                      condition: {
                        kind: 'over_over',
                        innings: markets.fastOver.innings,
                        targetOver: markets.fastOver.over,
                        line: markets.fastOver.line,
                      },
                    })
                  }
                  className="rounded-tile border border-telemetry/35 bg-telemetry/10 p-2.5 text-left hover:bg-telemetry/20"
                >
                  <p className="font-mono text-[10px] text-telemetry">YES · OVER</p>
                  <p className="text-xs font-semibold text-white">
                    Ov {markets.fastOver.over} &gt; {markets.fastOver.line}
                  </p>
                  <p className="font-display text-lg font-bold text-white">
                    {markets.fastOver.overOdds.toFixed(2)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    addLegToSlip({
                      marketType: 'fast_over',
                      side: 'back',
                      selectionLabel: `Over ${markets.fastOver.over}: Any 4 or 6`,
                      odds: markets.fastOver.boundaryOdds,
                      condition: {
                        kind: 'over_boundary',
                        innings: markets.fastOver.innings,
                        targetOver: markets.fastOver.over,
                      },
                    })
                  }
                  className="rounded-tile border border-boundary/35 bg-boundary/10 p-2.5 text-left hover:bg-boundary/20"
                >
                  <p className="font-mono text-[10px] text-boundary">OVER PROP</p>
                  <p className="text-xs font-semibold text-white">Boundary in Ov</p>
                  <p className="font-display text-lg font-bold text-boundary">
                    {markets.fastOver.boundaryOdds.toFixed(2)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    addLegToSlip({
                      marketType: 'fast_over',
                      side: 'back',
                      selectionLabel: `Over ${markets.fastOver.over}: Wicket Falls`,
                      odds: markets.fastOver.wicketOdds,
                      condition: {
                        kind: 'over_wicket',
                        innings: markets.fastOver.innings,
                        targetOver: markets.fastOver.over,
                      },
                    })
                  }
                  className="rounded-tile border border-wicket/35 bg-wicket/10 p-2.5 text-left hover:bg-wicket/20"
                >
                  <p className="font-mono text-[10px] text-red-300">OVER PROP</p>
                  <p className="text-xs font-semibold text-white">Wicket in Ov</p>
                  <p className="font-display text-lg font-bold text-red-200">
                    {markets.fastOver.wicketOdds.toFixed(2)}
                  </p>
                </button>
              </div>
            </SpotlightCard>

            {/* Session / Lambi In-Play Bracket */}
            <SpotlightCard className="p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                  Session / Lambi Runs ({markets.sessionMarket.label})
                </h3>
                <span className="font-mono text-xs text-boundary">
                  Line {markets.sessionMarket.line}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    addLegToSlip({
                      marketType: 'session',
                      side: 'back',
                      selectionLabel: `${markets.sessionMarket.label}: Under ${markets.sessionMarket.line}`,
                      odds: markets.sessionMarket.underOdds,
                      condition: {
                        kind: 'session_under',
                        innings: markets.sessionMarket.innings,
                        targetOver: markets.sessionMarket.targetOver,
                        line: markets.sessionMarket.line,
                      },
                    })
                  }
                  className="rounded-tile border border-pink-400/40 bg-pink-500/15 p-3 text-center transition hover:bg-pink-500/25"
                >
                  <span className="font-mono text-[10px] font-bold text-pink-300">NO (UNDER)</span>
                  <p className="font-display text-2xl font-extrabold text-white">
                    &lt; {markets.sessionMarket.line} @ {markets.sessionMarket.underOdds.toFixed(2)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    addLegToSlip({
                      marketType: 'session',
                      side: 'back',
                      selectionLabel: `${markets.sessionMarket.label}: Over ${markets.sessionMarket.line}`,
                      odds: markets.sessionMarket.overOdds,
                      condition: {
                        kind: 'session_over',
                        innings: markets.sessionMarket.innings,
                        targetOver: markets.sessionMarket.targetOver,
                        line: markets.sessionMarket.line,
                      },
                    })
                  }
                  className="rounded-tile border border-telemetry/40 bg-telemetry/15 p-3 text-center transition hover:bg-telemetry/25"
                >
                  <span className="font-mono text-[10px] font-bold text-telemetry">YES (OVER)</span>
                  <p className="font-display text-2xl font-extrabold text-white">
                    &gt; {markets.sessionMarket.line} @ {markets.sessionMarket.overOdds.toFixed(2)}
                  </p>
                </button>
              </div>
            </SpotlightCard>
          </div>

          {/* Right 4 Cols: 1-Tap Bet Slip & Open/Settled Bets + Cash Out */}
          <div className="space-y-5 lg:col-span-4">
            <SpotlightCard className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                  {comboMode ? 'Bet Builder Combo Slip' : '1-Tap Bet Slip'}
                </h3>
                {slipLegs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSlipLegs([])}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>

              {slipLegs.length === 0 ? (
                <p className="rounded-tile border border-dashed border-white/15 p-5 text-center text-xs text-slate-400">
                  Tap any <strong>Back</strong>, <strong>Lay</strong>, <strong>Fast Market</strong>
                  , or <strong>Session</strong> price to build your slip.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    {slipLegs.map((leg) => (
                      <div
                        key={leg.selectionLabel}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-obsidian/80 px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">{leg.selectionLabel}</p>
                          <p className="font-mono text-[10px] uppercase text-floodlight">
                            {leg.side} @ {leg.odds.toFixed(2)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSlipLegs((p) =>
                              p.filter((l) => l.selectionLabel !== leg.selectionLabel)
                            )
                          }
                          aria-label="Remove leg"
                          className="text-slate-400 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {STAKE_PRESETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setStake(amt)}
                        className={`rounded-lg border py-1 font-mono text-xs font-bold transition ${
                          stake === amt
                            ? 'border-floodlight bg-floodlight text-void'
                            : 'border-white/10 bg-obsidian text-slate-300 hover:border-white/30'
                        }`}
                      >
                        {amt}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="exchange-stake-input" className="text-slate-400">
                      Stake (KB Coins)
                    </label>
                    <input
                      id="exchange-stake-input"
                      name="exchangeStake"
                      type="number"
                      min={10}
                      max={50000}
                      value={stake}
                      onChange={(e) => setStake(Math.max(10, Number(e.target.value) || 10))}
                      className="w-28 rounded-lg border border-white/15 bg-obsidian px-2.5 py-1 text-right font-mono text-xs text-white"
                    />
                  </div>

                  <div className="space-y-1 rounded-tile border border-white/10 bg-obsidian/80 p-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Total Odds</span>
                      <span className="font-mono font-bold text-boundary">
                        {combinedOdds.toFixed(2)}x
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Risk / Liability</span>
                      <span className="font-mono text-white">{liability.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Est. Return</span>
                      <span className="font-mono font-bold text-floodlight">
                        {estPayout.toLocaleString()} KB
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={submitting || match.status === 'completed'}
                    onClick={() => void handlePlaceBet()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-floodlight py-2.5 text-xs font-bold text-void transition hover:brightness-110 disabled:opacity-45"
                  >
                    Place Virtual Order <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {flashMsg && (
                <p
                  className={`mt-2.5 text-xs ${
                    flashMsg.kind === 'ok' ? 'text-floodlight' : 'text-wicket'
                  }`}
                >
                  {flashMsg.text}
                </p>
              )}
            </SpotlightCard>

            {/* Open Bets + Cashout & Settled Book */}
            <SpotlightCard className="p-4">
              <h3 className="mb-3 font-display text-lg font-bold uppercase tracking-wider text-white">
                Positions &amp; Cash Out ({bets.length})
              </h3>
              {bets.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No orders on this match yet. Place a Back, Lay, or Fast Market bet above!
                </p>
              ) : (
                <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                  {bets.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-tile border border-white/[0.08] bg-obsidian/80 p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-white">{b.selectionLabel}</p>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            b.status === 'won'
                              ? 'bg-floodlight/20 text-floodlight'
                              : b.status === 'cashed_out'
                              ? 'bg-boundary/20 text-boundary'
                              : b.status === 'lost'
                              ? 'bg-wicket/20 text-red-200'
                              : 'bg-telemetry/20 text-telemetry'
                          }`}
                        >
                          {b.status}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-slate-400">
                        Risk {b.liability} @ {b.odds.toFixed(2)} →{' '}
                        {b.status === 'open'
                          ? `Win ${b.potentialPayout}`
                          : `Paid ${b.payout}`}
                      </p>
                      {b.status === 'open' && b.cashoutQuote !== null && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleCashout(b.id)}
                          className="mt-2 w-full rounded-lg border border-floodlight/40 bg-floodlight/15 py-1.5 font-mono text-[11px] font-bold text-floodlight transition hover:bg-floodlight/25"
                        >
                          Cash Out Now: {b.cashoutQuote.toLocaleString()} KB
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SpotlightCard>
          </div>
        </div>
      )}
    </div>
  );
}
