'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  ExternalLink,
  Globe,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  Radio,
  RefreshCw,
  Sparkles,
  Target,
  WifiOff,
} from 'lucide-react';
import {
  apiRequest,
  getWsBaseUrl,
  loadOfflineCache,
  saveOfflineCache,
  type AskResponse,
  type AuthUser,
  type BallDto,
  type Bucket,
  type ChatMessage,
  type LeaderboardEntry,
  type LiveWorldScore,
  type MatchFormat,
  type MatchScorecardDto,
  type MatchSummaryDto,
  type UserPrediction,
} from '@/lib/api';
import { ScoreboardHero } from './ScoreboardHero';
import { BallFeed } from './BallFeed';
import { ScorecardPanel } from './ScorecardPanel';
import { PredictPanel } from './PredictPanel';
import { ChatPanel } from './ChatPanel';
import { AskPanel } from './AskPanel';
import { AuthModal } from './AuthModal';
import { NewMatchModal } from './NewMatchModal';

type MobileTab = 'feed' | 'scorecard' | 'predict' | 'chat' | 'ask';
type DesktopTab = 'scorecard' | 'predict' | 'chat' | 'ask';
type WsStatus = 'connecting' | 'live' | 'dropped' | 'offline';

const AUTH_STORAGE_KEY = 'krikbuzz_auth_v1';

export function MatchCentre() {
  const [matches, setMatches] = useState<MatchSummaryDto[]>([]);
  const [worldScores, setWorldScores] = useState<LiveWorldScore[]>([]);
  const [syncingFeeds, setSyncingFeeds] = useState(false);
  const [matchId, setMatchId] = useState<string>('demo');
  const didAutoPickRef = useRef(false);
  const [match, setMatch] = useState<MatchSummaryDto | null>(null);
  const [scorecard, setScorecard] = useState<MatchScorecardDto | null>(null);
  const [balls, setBalls] = useState<BallDto[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<UserPrediction[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [newMatchModalOpen, setNewMatchModalOpen] = useState(false);

  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [desktopTab, setDesktopTab] = useState<DesktopTab>('scorecard');

  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  const [dropCountdown, setDropCountdown] = useState<number>(0);
  const [replayedNotice, setReplayedNotice] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const seqByMatchRef = useRef<Record<string, number>>({});
  const intentionalDropRef = useRef<boolean>(false);
  const isReconnectingRef = useRef<boolean>(false);
  const ballsRef = useRef<BallDto[]>([]);
  const matchIdRef = useRef<string>(matchId);

  useEffect(() => {
    ballsRef.current = balls;
  }, [balls]);

  useEffect(() => {
    matchIdRef.current = matchId;
  }, [matchId]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { token: string; user: AuthUser };
        if (parsed.token && parsed.user) {
          setToken(parsed.token);
          setUser(parsed.user);
        }
      }
    } catch {
      // Ignore invalid localStorage
    }
  }, []);

  const refreshMatchAndLists = useCallback(
    async (targetId: string, authToken?: string | null) => {
      const [allRes, worldRes, cardRes, lbRes, chatRes] = await Promise.all([
        apiRequest<{ matches: MatchSummaryDto[] }>('/api/matches'),
        apiRequest<{ scores: LiveWorldScore[] }>('/api/feeds/world').catch(() => ({ scores: [] })),
        apiRequest<MatchScorecardDto>(`/api/matches/${targetId}/scorecard`),
        apiRequest<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${targetId}/leaderboard`),
        apiRequest<{ messages: ChatMessage[] }>(`/api/matches/${targetId}/chat`),
      ]);
      setMatches(allRes.matches);
      setWorldScores(worldRes.scores);
      if (!didAutoPickRef.current && allRes.matches.length > 0) {
        didAutoPickRef.current = true;
        const firstReal = allRes.matches.find((m) => m.source !== 'simulated');
        if (firstReal && firstReal.id !== targetId) {
          setMatchId(firstReal.id);
        }
      }
      setMatch(cardRes.match);
      setScorecard(cardRes);
      setLeaderboard(lbRes.leaderboard);
      setChatMessages(chatRes.messages);
      setOfflineMode(false);

      if (authToken) {
        const pRes = await apiRequest<{ predictions: UserPrediction[] }>(
          `/api/matches/${targetId}/predictions/me`,
          { token: authToken }
        ).catch(() => ({ predictions: [] }));
        setMyPredictions(pRes.predictions);
      }
      return cardRes.match;
    },
    []
  );

  // Load selected match data on mount or match switch
  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setReplayedNotice(null);
      try {
        const [m, bRes] = await Promise.all([
          refreshMatchAndLists(matchId, token),
          apiRequest<{ balls: BallDto[] }>(`/api/matches/${matchId}/balls?since=0`),
        ]);
        if (!active) return;
        setBalls(bRes.balls);
        const maxSeq = bRes.balls.reduce((acc, b) => Math.max(acc, b.seq), m.lastSeq || 0);
        seqByMatchRef.current[matchId] = maxSeq;
        saveOfflineCache(matchId, m, bRes.balls);
      } catch {
        if (!active) return;
        const cached = loadOfflineCache(matchId);
        if (cached) {
          setMatch(cached.match);
          setBalls(cached.balls);
          seqByMatchRef.current[matchId] = cached.balls.reduce(
            (acc, b) => Math.max(acc, b.seq),
            0
          );
          setOfflineMode(true);
          setWsStatus('offline');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [matchId, refreshMatchAndLists, token]);

  // WebSocket live connection scoped to selected matchId
  const connectWebSocket = useCallback(
    (targetId: string) => {
      if (intentionalDropRef.current) return;

      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }

      const since = seqByMatchRef.current[targetId] ?? 0;
      setWsStatus('connecting');
      let replayCount = 0;

      const ws = new WebSocket(`${getWsBaseUrl()}?matchId=${targetId}&since=${since}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsStatus('live');
        setOfflineMode(false);
      };

      ws.onmessage = (event) => {
        if (matchIdRef.current !== targetId) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            seq?: number;
            commentary?: string;
            message?: ChatMessage;
            [key: string]: unknown;
          };

          if (msg.type === 'ball' && typeof msg.seq === 'number') {
            const incoming = msg as unknown as BallDto;
            const prevSeq = seqByMatchRef.current[targetId] ?? 0;
            if (incoming.seq > prevSeq) {
              seqByMatchRef.current[targetId] = incoming.seq;
            }
            if (isReconnectingRef.current) {
              replayCount += 1;
              setReplayedNotice(`Caught up +${replayCount} missed ball(s) from seq #${since}`);
            }

            setBalls((prev) => {
              if (prev.some((b) => b.seq === incoming.seq)) return prev;
              return [...prev, incoming].slice(-180);
            });

            void refreshMatchAndLists(targetId, token)
              .then((m) => {
                saveOfflineCache(targetId, m, [...ballsRef.current, incoming]);
              })
              .catch(() => {});
          } else if (msg.type === 'commentary' && typeof msg.seq === 'number' && msg.commentary) {
            setBalls((prev) =>
              prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary! } : b))
            );
          } else if (msg.type === 'chat' && msg.message) {
            const chatMsg = msg.message;
            setChatMessages((prev) =>
              prev.some((m) => m.id === chatMsg.id) ? prev : [...prev.slice(-49), chatMsg]
            );
          } else if (msg.type === 'world_scores' && Array.isArray(msg.scores)) {
            setWorldScores(msg.scores as LiveWorldScore[]);
          } else if (
            msg.type === 'prediction_scored' ||
            msg.type === 'summary' ||
            msg.type === 'match_update'
          ) {
            void refreshMatchAndLists(targetId, token).catch(() => {});
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (matchIdRef.current !== targetId) return;
        if (intentionalDropRef.current) {
          setWsStatus('dropped');
          return;
        }
        setWsStatus('offline');
        setTimeout(() => {
          if (!intentionalDropRef.current && matchIdRef.current === targetId) {
            isReconnectingRef.current = true;
            connectWebSocket(targetId);
          }
        }, 2500);
      };

      ws.onerror = () => {
        ws.close();
      };
    },
    [refreshMatchAndLists, token]
  );

  useEffect(() => {
    intentionalDropRef.current = false;
    isReconnectingRef.current = false;
    connectWebSocket(matchId);
    return () => {
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [matchId, connectWebSocket]);

  function triggerNetworkDropDemo() {
    if (dropCountdown > 0) return;
    intentionalDropRef.current = true;
    isReconnectingRef.current = true;
    setReplayedNotice(null);
    wsRef.current?.close();
    setWsStatus('dropped');
    setDropCountdown(8);

    const activeMatchId = matchId;
    const timer = setInterval(() => {
      setDropCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          intentionalDropRef.current = false;
          connectWebSocket(activeMatchId);
          setTimeout(() => {
            isReconnectingRef.current = false;
          }, 1500);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  async function handleAuth(
    mode: 'login' | 'signup',
    payload: { email: string; password: string; name?: string }
  ): Promise<AuthUser> {
    const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
    const res = await apiRequest<{ token: string; user: AuthUser }>(endpoint, {
      method: 'POST',
      body: payload,
    });
    setToken(res.token);
    setUser(res.user);
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: res.token, user: res.user }));
    await refreshMatchAndLists(matchId, res.token);
    return res.user;
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setMyPredictions([]);
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }

  async function handleCreateMatch(payload: {
    teamA: string;
    teamB: string;
    venue: string;
    format: MatchFormat;
    startImmediately: boolean;
  }) {
    if (!token) return;
    const res = await apiRequest<{ match: MatchSummaryDto }>('/api/matches', {
      method: 'POST',
      token,
      body: payload,
    });
    setMatchId(res.match.id);
    await refreshMatchAndLists(res.match.id, token);
  }

  async function handleStartMatch() {
    if (!token) return;
    setSimulating(true);
    try {
      await apiRequest(`/api/matches/${matchId}/status`, {
        method: 'PATCH',
        token,
        body: { status: 'active' },
      });
      await refreshMatchAndLists(matchId, token);
    } finally {
      setSimulating(false);
    }
  }

  async function handleSimulate(payload: Record<string, unknown>) {
    if (!token) return;
    setSimulating(true);
    try {
      await apiRequest(`/api/matches/${matchId}/score`, {
        method: 'POST',
        token,
        body: payload,
      });
      await refreshMatchAndLists(matchId, token);
    } finally {
      setSimulating(false);
    }
  }

  async function handleSubmitPrediction(innings: number, over: number, bucket: Bucket) {
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    await apiRequest(`/api/matches/${matchId}/predictions`, {
      method: 'POST',
      token,
      body: { innings, over, bucket },
    });
    await refreshMatchAndLists(matchId, token);
  }

  async function handleSendChat(text: string) {
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    await apiRequest(`/api/matches/${matchId}/chat`, {
      method: 'POST',
      token,
      body: { text },
    });
  }

  async function handleToggleReplay(action: 'start' | 'stop') {
    setSimulating(true);
    try {
      await apiRequest(`/api/matches/${matchId}/replay`, {
        method: 'POST',
        body: { action },
      });
      const bRes = await apiRequest<{ balls: BallDto[] }>(`/api/matches/${matchId}/balls?since=0`);
      setBalls(bRes.balls);
      seqByMatchRef.current[matchId] = bRes.balls.reduce((acc, b) => Math.max(acc, b.seq), 0);
      await refreshMatchAndLists(matchId, token);
    } finally {
      setSimulating(false);
    }
  }

  async function handleSyncWorldFeeds() {
    setSyncingFeeds(true);
    try {
      const [rssRes] = await Promise.all([
        apiRequest<{ scores: LiveWorldScore[] }>('/api/feeds/sync', { method: 'POST' }),
        apiRequest('/api/feeds/import-cricsheet', { method: 'POST' }).catch(() => null),
      ]);
      setWorldScores(rssRes.scores);
      await refreshMatchAndLists(matchId, token);
    } finally {
      setSyncingFeeds(false);
    }
  }

  async function handleAsk(question: string): Promise<AskResponse> {
    return apiRequest<AskResponse>(`/api/matches/${matchId}/ask`, {
      method: 'POST',
      body: { question },
    });
  }

  const latestBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const currentSeq = seqByMatchRef.current[matchId] ?? match?.lastSeq ?? 0;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-4 sm:px-6">
      {/* Top Broadcast Header */}
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-stadium/80 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-floodlight font-mono text-sm font-black text-obsidian">
            KB
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
              Krikbuzz <span className="text-floodlight">Live</span>
            </h1>
            <p className="text-xs text-slate-400">
              {match ? match.title : 'Connecting to match hub…'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs tabular-nums ${
              wsStatus === 'live'
                ? 'border-floodlight/40 bg-floodlight/10 text-floodlight'
                : wsStatus === 'dropped'
                ? 'border-boundary/40 bg-boundary/10 text-boundary'
                : 'border-wicket/40 bg-wicket/10 text-red-200'
            }`}
          >
            {wsStatus === 'live' ? (
              <Radio className="h-3.5 w-3.5 animate-pulse" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            {wsStatus === 'live' && `LIVE · seq #${currentSeq}`}
            {wsStatus === 'connecting' && 'SYNCING…'}
            {wsStatus === 'dropped' && `DROPPED (${dropCountdown}s)`}
            {wsStatus === 'offline' && (offlineMode ? 'OFFLINE CACHE' : 'RECONNECTING…')}
          </div>

          <button
            type="button"
            onClick={triggerNetworkDropDemo}
            disabled={dropCountdown > 0}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-boundary/50 hover:text-boundary disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${dropCountdown > 0 ? 'animate-spin' : ''}`} />
            {dropCountdown > 0 ? `Catching up in ${dropCountdown}s` : 'Simulate 8s Drop'}
          </button>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => setNewMatchModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-boundary/40 bg-boundary/15 px-3 py-1 text-xs font-semibold text-boundary hover:bg-boundary/25"
            >
              <Plus className="h-3.5 w-3.5" /> New Match
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 py-1 pl-3 pr-1.5 text-xs">
              <span className="font-medium text-white">{user.name}</span>
              <span className="rounded-full bg-floodlight/20 px-2 py-0.5 font-mono text-[10px] uppercase text-floodlight">
                {user.role}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-floodlight px-3.5 py-1.5 text-xs font-bold text-obsidian transition hover:brightness-110"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Live World Cricket Scores (ESPNcricinfo RSS) */}
      <section
        aria-label="Live world cricket scores"
        className="mb-3 rounded-2xl border border-floodlight/20 bg-stadium/75 px-3.5 py-2.5"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-floodlight">
            <Globe className="h-3.5 w-3.5" />
            Live World Scores (ESPNcricinfo RSS)
          </div>
          <button
            type="button"
            disabled={syncingFeeds}
            onClick={() => void handleSyncWorldFeeds()}
            className="inline-flex items-center gap-1 rounded-full border border-floodlight/30 bg-floodlight/10 px-2.5 py-0.5 text-[11px] font-medium text-floodlight hover:bg-floodlight/20 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${syncingFeeds ? 'animate-spin' : ''}`} />
            {syncingFeeds ? 'Syncing…' : 'Sync Live World'}
          </button>
        </div>

        {worldScores.length === 0 ? (
          <p className="text-xs text-slate-400">
            Fetching live international & league scores from static.cricinfo.com…
          </p>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {worldScores.map((ws) => {
              const targetMatchId = `cricinfo-${ws.matchId}`;
              const isSelected = matchId === targetMatchId;
              return (
                <div
                  key={ws.matchId}
                  onClick={() => setMatchId(targetMatchId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setMatchId(targetMatchId);
                  }}
                  className={`min-w-[240px] shrink-0 cursor-pointer rounded-xl border px-3 py-2 text-xs transition ${
                    isSelected
                      ? 'border-floodlight bg-floodlight/15'
                      : 'border-white/10 bg-obsidian/70 hover:border-floodlight/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className={ws.isLive ? 'font-bold text-floodlight' : 'text-slate-400'}>
                      {ws.isLive ? '● LIVE NOW (OPEN)' : 'FIXTURE'}
                    </span>
                    <a
                      href={ws.link}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Open ${ws.title} on ESPNcricinfo`}
                      className="text-slate-400 hover:text-floodlight"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="mt-1 truncate font-medium text-white">{ws.title}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Multi-Match Ball-by-Ball Ticker Switcher */}
      <div
        aria-label="Ball-by-ball matches"
        className="mb-4 flex gap-2.5 overflow-x-auto pb-1"
      >
        {matches.map((m) => {
          const selected = m.id === matchId;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMatchId(m.id)}
              className={`min-w-[225px] shrink-0 rounded-xl border px-3 py-2 text-left transition ${
                selected
                  ? 'border-floodlight bg-floodlight/10 shadow-lg'
                  : 'border-white/10 bg-stadium/70 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
                <span
                  className={
                    m.status === 'active'
                      ? 'text-floodlight'
                      : m.status === 'upcoming'
                      ? 'text-boundary'
                      : 'text-slate-400'
                  }
                >
                  {m.status === 'active' ? '● LIVE' : m.status.toUpperCase()} · {m.format}
                </span>
                <span className="font-mono text-slate-400">
                  {m.source === 'simulated'
                    ? 'DEMO'
                    : m.source === 'cricsheet'
                    ? 'CRICSHEET'
                    : m.source === 'cricinfo-rss'
                    ? 'CRICINFO'
                    : 'OFFICIAL'}
                </span>
              </div>
              <p className="mt-1 truncate text-xs font-semibold text-white">{m.title}</p>
              <p className="mt-0.5 font-mono text-xs text-slate-300 tabular-nums">
                {m.status === 'upcoming'
                  ? 'Toss pending'
                  : `${m.runs}/${m.wickets} (${m.overs} ov)`}
              </p>
            </button>
          );
        })}
      </div>

      {replayedNotice && (
        <div
          role="status"
          className="mb-4 flex items-center justify-between rounded-xl border border-floodlight/40 bg-floodlight/10 px-4 py-2 text-xs font-medium text-floodlight"
        >
          <span>{replayedNotice} — zero deliveries lost.</span>
          <button
            type="button"
            onClick={() => setReplayedNotice(null)}
            className="text-slate-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Hero Scoreboard */}
      {match ? (
        <ScoreboardHero
          match={match}
          latestBall={latestBall}
          isAdmin={user?.role === 'admin'}
          onSimulate={handleSimulate}
          onStartMatch={handleStartMatch}
          onToggleReplay={handleToggleReplay}
          simulating={simulating}
        />
      ) : (
        <div className="h-44 animate-pulse rounded-2xl border border-white/10 bg-stadium/70" />
      )}

      {/* Mobile Navigation Tabs (< lg) */}
      <nav
        aria-label="Match sections"
        className="mt-4 grid grid-cols-5 gap-1 rounded-xl border border-white/10 bg-stadium/90 p-1 lg:hidden"
      >
        {[
          { id: 'feed' as MobileTab, label: 'Feed', icon: Activity },
          { id: 'scorecard' as MobileTab, label: 'Card', icon: BarChart3 },
          { id: 'predict' as MobileTab, label: 'Predict', icon: Target },
          { id: 'chat' as MobileTab, label: 'Chat', icon: MessageSquare },
          { id: 'ask' as MobileTab, label: 'Ask AI', icon: Sparkles },
        ].map((t) => {
          const Icon = t.icon;
          const active = mobileTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMobileTab(t.id)}
              className={`flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-semibold transition ${
                active ? 'bg-floodlight text-obsidian' : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* Main Content Grid */}
      <main className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Live Ball Feed */}
        <section
          className={`lg:col-span-6 ${mobileTab === 'feed' ? 'block' : 'hidden lg:block'}`}
        >
          <BallFeed
            balls={balls}
            highlights={match?.highlights || []}
            loading={loading}
          />
        </section>

        {/* Right: Scorecard / Predict / Chat / Ask Hub */}
        <section className="lg:col-span-6">
          <div className="mb-4 hidden grid-cols-4 gap-1.5 rounded-xl border border-white/10 bg-stadium/90 p-1 lg:grid">
            {[
              { id: 'scorecard' as DesktopTab, label: 'Scorecard', icon: BarChart3 },
              { id: 'predict' as DesktopTab, label: 'Predict', icon: Target },
              { id: 'chat' as DesktopTab, label: 'Fan Chat', icon: MessageSquare },
              { id: 'ask' as DesktopTab, label: 'Ask Match', icon: Sparkles },
            ].map((t) => {
              const Icon = t.icon;
              const active = desktopTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDesktopTab(t.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                    active ? 'bg-floodlight text-obsidian' : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div
            className={`${mobileTab === 'scorecard' ? 'block lg:hidden' : 'hidden'} ${
              desktopTab === 'scorecard' ? 'lg:block' : ''
            }`}
          >
            <ScorecardPanel scorecard={scorecard} />
          </div>

          <div
            className={`${mobileTab === 'predict' ? 'block lg:hidden' : 'hidden'} ${
              desktopTab === 'predict' ? 'lg:block' : ''
            }`}
          >
            {match && (
              <PredictPanel
                match={match}
                user={user}
                myPredictions={myPredictions}
                leaderboard={leaderboard}
                onSubmitPrediction={handleSubmitPrediction}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}
          </div>

          <div
            className={`${mobileTab === 'chat' ? 'block lg:hidden' : 'hidden'} ${
              desktopTab === 'chat' ? 'lg:block' : ''
            }`}
          >
            <ChatPanel
              user={user}
              messages={chatMessages}
              onSendMessage={handleSendChat}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          </div>

          <div
            className={`${mobileTab === 'ask' ? 'block lg:hidden' : 'hidden'} ${
              desktopTab === 'ask' ? 'lg:block' : ''
            }`}
          >
            <AskPanel onAsk={handleAsk} />
          </div>
        </section>
      </main>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuth={handleAuth}
      />

      <NewMatchModal
        open={newMatchModalOpen}
        onClose={() => setNewMatchModalOpen(false)}
        onCreate={handleCreateMatch}
      />
    </div>
  );
}
