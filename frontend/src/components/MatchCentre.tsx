'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Activity,
  BarChart3,
  Bell,
  BellOff,
  Coins,
  Crown,
  ExternalLink,
  Globe,
  Home,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  Radio,
  RefreshCw,
  Shield,
  Sliders,
  Target,
  TrendingUp,
  User,
  Users,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  apiRequest,
  getApiBaseUrl,
  getWsBaseUrl,
  loadOfflineCache,
  saveOfflineCache,
  type AskResponse,
  type AuthUser,
  type BallDto,
  type Bucket,
  type ChatMessage,
  type CrowdReaction,
  type LeaderboardEntry,
  type LiveWorldScore,
  type MatchFormat,
  type MatchScorecardDto,
  type MatchSummaryDto,
  type UserPrediction,
} from '@/lib/api';
import {
  buildBroadcastQueue,
  buildHumanBallSegments,
  buildHumanMatchIntro,
  type BroadcastCue,
  type BroadcastMode,
  type BroadcastSegment,
} from '@/lib/commentarySpeech';
import { stadiumAudio } from '@/lib/stadiumAudio';
import { ScoreboardHero } from './ScoreboardHero';
import { BallFeed } from './BallFeed';
import { ScorecardPanel } from './ScorecardPanel';
import { PredictPanel } from './PredictPanel';
import { ChatPanel } from './ChatPanel';
import { AskPanel } from './AskPanel';
import { WhatIfLab } from './WhatIfLab';
import { AuthModal } from './AuthModal';
import { NewMatchModal } from './NewMatchModal';
import { PlayerModal } from './PlayerModal';
import { MatchAnalyticsView, PlayerStatsHub } from './DeepStatsHub';
import { ExchangePanel } from './ExchangePanel';
import { FantasyPanel } from './FantasyPanel';
import { SquadPanel } from './SquadPanel';
import { HomeShowcase } from './HomeShowcase';

type StudioView = 'home' | 'centre' | 'squads' | 'exchange' | 'fantasy' | 'analytics' | 'players';
type MobileTab = 'scorecard' | 'feed' | 'predict' | 'chat' | 'ask' | 'whatif';
type ArenaTab = 'all' | 'predict' | 'chat' | 'ask' | 'whatif';
type WsStatus = 'connecting' | 'live' | 'dropped' | 'offline';

function matchPriorityRank(m: MatchSummaryDto): number {
  if (m.status === 'active') return 0; // Live matches ALWAYS first
  if (m.status === 'upcoming') return 1; // Upcoming fixtures second
  if (m.source === 'cricsheet' && m.lastSeq > 20) return 2; // Full ball-by-ball with XI
  return 3; // Other completed matches
}

function filterAndSortRealMatches(list: MatchSummaryDto[]): MatchSummaryDto[] {
  return list
    .filter((m) => m.source !== 'simulated')
    .filter((m) => !/no match in progress/i.test(m.title))
    .filter((m) => !(m.id.startsWith('cricapi-') && m.runs === 0 && m.lastSeq === 0))
    .sort((a, b) => {
      const rankDiff = matchPriorityRank(a) - matchPriorityRank(b);
      if (rankDiff !== 0) return rankDiff;
      return Number(b.lastSeq > 20) - Number(a.lastSeq > 20);
    });
}

const AUTH_STORAGE_KEY = 'krikbuzz_auth_v1';

const BROADCAST_VOICES = [
  { id: 'K24eC7JpUgk8zMtQYrpV', label: 'Commentator 1 (Lead)' },
  { id: 'rhrTtcf6LsELC9peEFwi', label: 'Commentator 2 (Alt)' },
];

export function MatchCentre() {
  const [matches, setMatches] = useState<MatchSummaryDto[]>([]);
  const [worldScores, setWorldScores] = useState<LiveWorldScore[]>([]);
  const [syncingFeeds, setSyncingFeeds] = useState(false);
  const [matchId, setMatchId] = useState<string | null>(null);

  const [match, setMatch] = useState<MatchSummaryDto | null>(null);
  const [scorecard, setScorecard] = useState<MatchScorecardDto | null>(null);
  const [balls, setBalls] = useState<BallDto[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<UserPrediction[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<CrowdReaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [newMatchModalOpen, setNewMatchModalOpen] = useState(false);
  const [playerModalOpen, setPlayerModalOpen] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null);

  const [studioView, setStudioView] = useState<StudioView>('home');
  const [liveRefreshSignal, setLiveRefreshSignal] = useState(0);
  const [showAllMatches, setShowAllMatches] = useState(false);
  const [showWorldTicker, setShowWorldTicker] = useState(false);
  const [centreStageTab, setCentreStageTab] = useState<'scorecard' | 'feed' | 'squads'>('scorecard');
  const [mobileTab, setMobileTab] = useState<MobileTab>('scorecard');
  const [arenaTab, setArenaTab] = useState<ArenaTab>('predict');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [crowdFx, setCrowdFx] = useState(true);
  const [wicketAlerts, setWicketAlerts] = useState(false);
  const [hasDemoSim, setHasDemoSim] = useState(false);
  const [broadcastMode, setBroadcastMode] = useState<BroadcastMode>('highlights');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioNote, setAudioNote] = useState<string | null>(null);
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(BROADCAST_VOICES[0].id);
  const [broadcastStatus, setBroadcastStatus] = useState<{
    active: boolean;
    mode: BroadcastMode;
    cueIndex: number;
    totalCues: number;
    overLabel: string;
    outcomeTag: string;
    speakingLine: string;
    ballSeq: number | null;
  } | null>(null);

  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  const [wsReadyMatchId, setWsReadyMatchId] = useState<string | null>(null);
  const [dropCountdown, setDropCountdown] = useState<number>(0);
  const [replayedNotice, setReplayedNotice] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const seqByMatchRef = useRef<Record<string, number>>({});
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionalDropRef = useRef<boolean>(false);
  const isReconnectingRef = useRef<boolean>(false);
  const ballsRef = useRef<BallDto[]>([]);
  const matchRef = useRef<MatchSummaryDto | null>(null);
  const matchIdRef = useRef<string | null>(matchId);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lastBroadcastSeqRef = useRef<Record<string, number>>({});
  const hasAnimatedEntranceRef = useRef<boolean>(false);
  const audioRef = useRef<boolean>(false);
  const wicketAlertsRef = useRef<boolean>(false);
  const speechQueueIdRef = useRef<number>(0);
  const activeAudioElRef = useRef<HTMLAudioElement | null>(null);
  const broadcastCuesRef = useRef<BroadcastCue[]>([]);
  const broadcastModeRef = useRef<BroadcastMode>('highlights');
  const prefetchCacheRef = useRef<Map<string, Promise<string | null>>>(new Map());

  useEffect(() => {
    ballsRef.current = balls;
  }, [balls]);

  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  useEffect(() => {
    matchIdRef.current = matchId;
  }, [matchId]);

  useEffect(() => {
    audioRef.current = audioEnabled;
  }, [audioEnabled]);

  // Deep linking & scroll reset: keep URL in sync and jump to top on view switch
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (!matchId) return;
    const url = new URL(window.location.href);
    url.searchParams.set('view', studioView);
    url.searchParams.set('matchId', matchId);
    window.history.replaceState({}, '', `${url.pathname}?${url.searchParams.toString()}`);
  }, [studioView, matchId]);

  useEffect(() => {
    wicketAlertsRef.current = wicketAlerts;
  }, [wicketAlerts]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem('krikbuzz_offline_cache_v1:demo');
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

  useEffect(() => {
    if (!match || hasAnimatedEntranceRef.current || !stageRef.current) return;
    hasAnimatedEntranceRef.current = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      const targets = document.querySelectorAll('[data-bento-reveal]');
      if (targets.length === 0) return;
      gsap.from(targets, {
        y: 18,
        opacity: 0,
        duration: 0.58,
        stagger: 0.06,
        ease: 'expo.out',
        clearProps: 'transform,opacity',
      });
    }, stageRef);
    return () => ctx.revert();
  }, [match]);

  useEffect(() => {
    if (typeof window !== 'undefined' && !activeAudioElRef.current) {
      activeAudioElRef.current = new Audio();
    }
  }, []);

  const clearPrefetchCache = useCallback(() => {
    for (const p of prefetchCacheRef.current.values()) {
      void p.then((objUrl) => {
        if (objUrl && objUrl.startsWith('blob:')) {
          URL.revokeObjectURL(objUrl);
        }
      });
    }
    prefetchCacheRef.current.clear();
  }, []);

  const stopAllSpeech = useCallback(() => {
    speechQueueIdRef.current += 1;
    broadcastCuesRef.current = [];
    clearPrefetchCache();
    stadiumAudio.stopAmbience();
    if (activeAudioElRef.current) {
      activeAudioElRef.current.onplaying = null;
      activeAudioElRef.current.onended = null;
      activeAudioElRef.current.onerror = null;
      activeAudioElRef.current.pause();
      activeAudioElRef.current.removeAttribute('src');
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    }
    setIsSpeaking(false);
    setBroadcastStatus(null);
  }, [clearPrefetchCache]);

  const buildTtsUrl = useCallback((seg: BroadcastSegment, voiceId: string) => {
    return `${getApiBaseUrl()}/api/tts?text=${encodeURIComponent(
      seg.text
    )}&voice=${encodeURIComponent(voiceId)}&energy=${encodeURIComponent(seg.energy)}`;
  }, []);

  const prefetchTtsUrl = useCallback((url: string): Promise<string | null> => {
    const existing = prefetchCacheRef.current.get(url);
    if (existing) return existing;
    const req = fetch(url)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => (blob && blob.size > 0 ? URL.createObjectURL(blob) : null))
      .catch(() => null);
    prefetchCacheRef.current.set(url, req);
    return req;
  }, []);

  const playCueList = useCallback(
    (cues: BroadcastCue[], mode: BroadcastMode, startCueIdx = 0) => {
      if (cues.length === 0 || typeof window === 'undefined') return;
      stopAllSpeech();
      broadcastCuesRef.current = cues;
      broadcastModeRef.current = mode;

      stadiumAudio.setEnabled(crowdFx);
      stadiumAudio.startAmbience();

      const runId = ++speechQueueIdRef.current;
      const audio = activeAudioElRef.current || new Audio();
      activeAudioElRef.current = audio;

      // Single consistent human commentator voice — zero "2 AI bots" ping-pong
      const leadVoice = selectedVoiceName || BROADCAST_VOICES[0].id;

      let cueIdx = Math.max(0, Math.min(startCueIdx, cues.length - 1));
      let segIdx = 0;

      const getSegmentAt = (cIdx: number, sIdx: number) => cues[cIdx]?.segments[sIdx] || null;
      const getNextCoords = (cIdx: number, sIdx: number): [number, number] | null => {
        if (!cues[cIdx]) return null;
        if (sIdx + 1 < cues[cIdx].segments.length) return [cIdx, sIdx + 1];
        if (cIdx + 1 < cues.length) return [cIdx + 1, 0];
        return null;
      };

      const playCurrent = async () => {
        if (speechQueueIdRef.current !== runId) return;
        const cue = cues[cueIdx];
        const seg = cue?.segments[segIdx];
        if (!cue || !seg) {
          stadiumAudio.stopAmbience();
          setIsSpeaking(false);
          setAudioEnabled(false);
          setBroadcastStatus(null);
          return;
        }

        if (cue.ballSeq !== null && matchIdRef.current) {
          lastBroadcastSeqRef.current[`${matchIdRef.current}:${mode}`] = cue.ballSeq;
          try {
            localStorage.setItem(
              `kb_comm_pos_${matchIdRef.current}_${mode}`,
              String(cue.ballSeq)
            );
          } catch {
            // Ignore storage quota issues
          }
        }
        setBroadcastStatus({
          active: true,
          mode,
          cueIndex: cueIdx,
          totalCues: cues.length,
          overLabel: cue.overLabel,
          outcomeTag: cue.outcomeTag,
          speakingLine: seg.text,
          ballSeq: cue.ballSeq,
        });

        // Fire matching stadium roar immediately on big moments
        if (seg.energy === 'climax') {
          stadiumAudio.triggerCrowdRoar(cue.outcomeTag === 'W' ? 'wicket' : 'climax');
        } else if (seg.energy === 'hype' && (cue.outcomeTag === '4' || cue.outcomeTag === 'NB')) {
          stadiumAudio.triggerCrowdRoar('hype');
        }

        // Prefetch next 2 segments in background for continuous radio cadence
        const next1 = getNextCoords(cueIdx, segIdx);
        if (next1) {
          const nSeg1 = getSegmentAt(next1[0], next1[1]);
          if (nSeg1) void prefetchTtsUrl(buildTtsUrl(nSeg1, leadVoice));
          const next2 = getNextCoords(next1[0], next1[1]);
          if (next2) {
            const nSeg2 = getSegmentAt(next2[0], next2[1]);
            if (nSeg2) void prefetchTtsUrl(buildTtsUrl(nSeg2, leadVoice));
          }
        }

        const directUrl = buildTtsUrl(seg, leadVoice);
        const prefetchedPromise = prefetchCacheRef.current.get(directUrl);
        let srcUrl = directUrl;
        if (prefetchedPromise) {
          const blobUrl = await prefetchedPromise;
          if (speechQueueIdRef.current !== runId) return;
          if (blobUrl) srcUrl = blobUrl;
        }

        audio.onplaying = () => {
          if (speechQueueIdRef.current === runId) {
            setIsSpeaking(true);
            setAudioNote(null);
          }
        };

        audio.onended = () => {
          if (speechQueueIdRef.current !== runId) return;
          const next = getNextCoords(cueIdx, segIdx);
          if (!next) {
            stadiumAudio.stopAmbience();
            setIsSpeaking(false);
            setAudioEnabled(false);
            setBroadcastStatus(null);
            return;
          }
          cueIdx = next[0];
          segIdx = next[1];
          setTimeout(() => {
            void playCurrent();
          }, seg.pauseAfterMs || 40);
        };

        audio.onerror = () => {
          if (speechQueueIdRef.current !== runId) return;
          const next = getNextCoords(cueIdx, segIdx);
          if (next && cues.length > 1) {
            cueIdx = next[0];
            segIdx = next[1];
            void playCurrent();
            return;
          }
          stadiumAudio.stopAmbience();
          setIsSpeaking(false);
          setAudioNote('Neural audio failed to load. Check server connection.');
        };

        audio.src = srcUrl;
        audio.volume = 1.0;
        audio.defaultPlaybackRate = 1.1;
        audio.playbackRate = 1.1;
        (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
        const playPromise = audio.play();
        if (playPromise) {
          playPromise.catch(() => {
            if (speechQueueIdRef.current === runId) {
              stadiumAudio.stopAmbience();
              setIsSpeaking(false);
              setAudioNote('Click Audio Commentary again to allow browser playback.');
            }
          });
        }
      };

      void playCurrent();
    },
    [buildTtsUrl, crowdFx, prefetchTtsUrl, selectedVoiceName, stopAllSpeech]
  );

  const playSegments = useCallback(
    (segments: BroadcastSegment[], _interrupt = true, label = 'Single Call', ballSeq: number | null = null) => {
      if (segments.length === 0) return;
      playCueList(
        [
          {
            id: `single-${ballSeq ?? Date.now()}`,
            ballSeq,
            innings: 1,
            overLabel: label,
            outcomeTag: 'CALL',
            segments,
          },
        ],
        'live',
        0
      );
    },
    [playCueList]
  );

  const startBroadcast = useCallback(
    (mode: BroadcastMode, startFromSeq?: number) => {
      setBroadcastMode(mode);
      setAudioEnabled(true);
      setAudioNote(null);

      if (mode === 'live') {
        const segments: BroadcastSegment[] = [];
        if (matchRef.current) {
          segments.push(...buildHumanMatchIntro(matchRef.current, 'live'));
        }
        const recent1 = ballsRef.current.slice(-1);
        for (const b of recent1) {
          segments.push(...buildHumanBallSegments(b, matchRef.current));
        }
        if (segments.length === 0) {
          segments.push({ text: 'Live audio commentary is now active.', energy: 'normal' });
        }
        playSegments(segments, true, 'Live Commentary', recent1[0]?.seq ?? null);
        return;
      }

      // Resume from where commentary stopped if no explicit startFromSeq was passed
      let effectiveStartSeq = startFromSeq;
      if (effectiveStartSeq === undefined && matchIdRef.current) {
        const memKey = `${matchIdRef.current}:${mode}`;
        effectiveStartSeq = lastBroadcastSeqRef.current[memKey];
        if (effectiveStartSeq === undefined) {
          try {
            const saved = localStorage.getItem(`kb_comm_pos_${matchIdRef.current}_${mode}`);
            if (saved && Number(saved) > 0) effectiveStartSeq = Number(saved);
          } catch {
            // Ignore storage errors
          }
        }
      }

      const cues = buildBroadcastQueue(ballsRef.current, matchRef.current, mode, effectiveStartSeq);
      if (cues.length === 0) {
        playSegments(
          [
            {
              text:
                mode === 'highlights'
                  ? 'No boundaries or wickets recorded yet in this match.'
                  : 'No ball-by-ball deliveries available for this match yet.',
              energy: 'normal',
            },
          ],
          true
        );
        return;
      }
      playCueList(cues, mode, 0);
    },
    [playCueList, playSegments]
  );

  const stepBroadcastCue = useCallback(
    (delta: -1 | 1) => {
      const cues = broadcastCuesRef.current;
      if (cues.length === 0 || !broadcastStatus) return;
      const nextIdx = Math.max(0, Math.min(cues.length - 1, broadcastStatus.cueIndex + delta));
      playCueList([...cues], broadcastStatus.mode, nextIdx);
    },
    [broadcastStatus, playCueList]
  );

  const jumpToBroadcastInnings = useCallback(
    (targetInnings: 1 | 2) => {
      const cues = broadcastCuesRef.current;
      if (cues.length > 0 && broadcastStatus?.active) {
        const idx = cues.findIndex((c) => c.innings === targetInnings);
        if (idx >= 0) {
          playCueList([...cues], broadcastStatus.mode, idx);
          return;
        }
      }
      const firstInnBall = [...ballsRef.current]
        .sort((a, b) => a.seq - b.seq)
        .find((b) => b.innings === targetInnings);
      startBroadcast(broadcastMode === 'live' ? 'full' : broadcastMode, firstInnBall?.seq);
    },
    [broadcastMode, broadcastStatus, playCueList, startBroadcast]
  );

  function handleToggleAudio() {
    if (audioEnabled) {
      stopAllSpeech();
      setAudioEnabled(false);
      setAudioNote(null);
      return;
    }

    // If match has full deliveries, default Highlights / Full Match; if live RSS summary, use Live
    const modeToUse: BroadcastMode =
      ballsRef.current.length > 5 && broadcastMode === 'live'
        ? 'highlights'
        : ballsRef.current.length <= 2
        ? 'live'
        : broadcastMode;
    startBroadcast(modeToUse);
  }

  const refreshMatchAndLists = useCallback(
    async (targetId: string, authToken?: string | null) => {
      const [allRes, worldRes, cardRes, lbRes, chatRes] = await Promise.all([
        apiRequest<{ matches: MatchSummaryDto[] }>('/api/matches'),
        apiRequest<{ scores: LiveWorldScore[] }>('/api/feeds/world').catch(() => ({ scores: [] })),
        apiRequest<MatchScorecardDto>(`/api/matches/${targetId}/scorecard`),
        apiRequest<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${targetId}/leaderboard`),
        apiRequest<{ messages: ChatMessage[] }>(`/api/matches/${targetId}/chat`),
      ]);
      setHasDemoSim(allRes.matches.some((m) => m.id === 'demo'));
      const realMatches = filterAndSortRealMatches(allRes.matches);
      setMatches(realMatches);
      setWorldScores(worldRes.scores);
      setMatch(cardRes.match);
      setScorecard(cardRes);
      setLeaderboard(lbRes.leaderboard);
      setChatMessages(chatRes.messages);
      setOfflineMode(false);
      setLiveRefreshSignal((n) => n + 1);

      if (authToken) {
        const pRes = await apiRequest<{ predictions: UserPrediction[] }>(
          `/api/matches/${targetId}/predictions/me`,
          { token: authToken }
        ).catch(() => ({ predictions: [] }));
        setMyPredictions(pRes.predictions);
      }
      return { match: cardRes.match, scorecard: cardRes };
    },
    []
  );

  const scheduleRefresh = useCallback(
    (targetId: string, authToken?: string | null) => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        if (matchIdRef.current !== targetId) return;
        void refreshMatchAndLists(targetId, authToken)
          .then((res) => {
            saveOfflineCache(targetId, res.match, ballsRef.current, res.scorecard);
          })
          .catch(() => {});
      }, 320);
    },
    [refreshMatchAndLists]
  );

  // Discover real matches on startup before opening any match/WebSocket
  useEffect(() => {
    if (matchId) return;
    let active = true;
    async function bootstrapRealMatches() {
      try {
        const [allRes, worldRes] = await Promise.all([
          apiRequest<{ matches: MatchSummaryDto[] }>('/api/matches'),
          apiRequest<{ scores: LiveWorldScore[] }>('/api/feeds/world').catch(() => ({ scores: [] })),
        ]);
        if (!active) return;
        setHasDemoSim(allRes.matches.some((m) => m.id === 'demo'));
        const params =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const requestedId = params?.get('matchId') || null;
        const requestedView = params?.get('view') as StudioView | null;
        const validViews: StudioView[] = [
          'home',
          'centre',
          'squads',
          'exchange',
          'fantasy',
          'analytics',
          'players',
        ];
        if (requestedId && allRes.matches.some((m) => m.id === requestedId)) {
          const realMatches = filterAndSortRealMatches(allRes.matches);
          setMatches(realMatches);
          setWorldScores(worldRes.scores);
          setMatchId(requestedId);
          setStudioView(
            requestedView && validViews.includes(requestedView) ? requestedView : 'centre'
          );
          return;
        }
        if (requestedView && validViews.includes(requestedView)) {
          setStudioView(requestedView);
        }
        const realMatches = filterAndSortRealMatches(allRes.matches);
        setMatches(realMatches);
        setWorldScores(worldRes.scores);
        if (realMatches.length > 0) {
          const fullT20 = realMatches.find((m) => m.maxOvers <= 20 && m.lastSeq > 20);
          const fullAny = realMatches.find((m) => m.lastSeq > 20);
          setMatchId((fullT20 || fullAny || realMatches[0]).id);
        } else if (allRes.matches.length > 0) {
          setMatchId(allRes.matches[0].id);
        } else {
          setLoading(false);
        }
      } catch {
        if (active) setLoading(false);
      }
    }
    void bootstrapRealMatches();
    return () => {
      active = false;
    };
  }, [matchId]);

  useEffect(() => {
    if (!matchId) return;
    stopAllSpeech();
    setAudioEnabled(false);
    setWsReadyMatchId(null);
    // Clear previous match's players, balls & scorecard immediately so nothing stale flashes
    setScorecard(null);
    setBalls([]);
    setMyPredictions([]);
    setLeaderboard([]);
    setChatMessages([]);
    const currentId = matchId;
    let active = true;
    async function init() {
      setLoading(true);
      setReplayedNotice(null);
      setReactions([]);
      try {
        const [res, bRes] = await Promise.all([
          refreshMatchAndLists(currentId, token),
          apiRequest<{ balls: BallDto[] }>(`/api/matches/${currentId}/balls?since=0`),
        ]);
        if (!active) return;
        setBalls(bRes.balls);
        const maxSeq = bRes.balls.reduce((acc, b) => Math.max(acc, b.seq), res.match.lastSeq || 0);
        seqByMatchRef.current[currentId] = maxSeq;
        saveOfflineCache(currentId, res.match, bRes.balls, res.scorecard);
      } catch {
        if (!active) return;
        const cached = loadOfflineCache(currentId);
        if (cached) {
          setMatch(cached.match);
          if (cached.scorecard) setScorecard(cached.scorecard);
          setBalls(cached.balls);
          seqByMatchRef.current[currentId] = cached.balls.reduce(
            (acc, b) => Math.max(acc, b.seq),
            0
          );
          setOfflineMode(true);
          setWsStatus('offline');
        }
      } finally {
        if (active) {
          setLoading(false);
          setWsReadyMatchId(currentId);
        }
      }
    }
    void init();
    return () => {
      active = false;
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, [matchId, refreshMatchAndLists, stopAllSpeech, token]);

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
            const isBrandNew = incoming.seq > prevSeq;
            if (isBrandNew) {
              seqByMatchRef.current[targetId] = incoming.seq;
              if (!isReconnectingRef.current && audioRef.current) {
                const priorInInn = ballsRef.current.filter(
                  (b) => b.innings === incoming.innings && b.seq < incoming.seq
                );
                const allInInn = [...priorInInn, incoming];
                const score = allInInn.reduce((s, b) => s + b.totalRuns, 0);
                const wickets = allInInn.filter((b) => b.wicket).length;
                const prevBatterRuns = priorInInn
                  .filter((b) => b.batter === incoming.batter)
                  .reduce((s, b) => s + b.runs, 0);
                const batterRunsAfter = prevBatterRuns + incoming.runs;
                const batterBallsAfter = allInInn.filter(
                  (b) => b.batter === incoming.batter && b.extrasType !== 'wide'
                ).length;
                const prevBall = priorInInn[priorInInn.length - 1];
                const backToBackBoundary =
                  (incoming.runs === 4 || incoming.runs === 6) &&
                  Boolean(prevBall && (prevBall.runs === 4 || prevBall.runs === 6));
                let dotStreak = 0;
                for (let i = allInInn.length - 1; i >= 0; i -= 1) {
                  if (allInInn[i].legalBall && allInInn[i].totalRuns === 0 && !allInInn[i].wicket) {
                    dotStreak += 1;
                  } else break;
                }
                const endOfOver = incoming.legalBall && incoming.ballInOver === 6;
                const overLabel = `Inn ${incoming.innings} · ${incoming.over - 1}.${incoming.ballInOver}`;
                playSegments(
                  buildHumanBallSegments(incoming, matchRef.current, {
                    score,
                    wickets,
                    batterRunsAfter,
                    batterBallsAfter,
                    crossedFifty: prevBatterRuns < 50 && batterRunsAfter >= 50,
                    crossedHundred: prevBatterRuns < 100 && batterRunsAfter >= 100,
                    backToBackBoundary,
                    dotStreak,
                    endOfOver,
                    oversPlayedLabel: `${incoming.over}.0`,
                    target: matchRef.current?.target ?? null,
                  }),
                  true,
                  overLabel,
                  incoming.seq
                );
              }
              if (
                incoming.wicket &&
                wicketAlertsRef.current &&
                typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'granted'
              ) {
                const title = `WICKET! ${incoming.batter} OUT`;
                const body =
                  incoming.commentary ||
                  `${incoming.bowler} strikes (${incoming.wicketType || 'out'})!`;
                if ('serviceWorker' in navigator) {
                  void navigator.serviceWorker.ready
                    .then((reg) => reg.showNotification(title, { body, icon: '/icon.svg' }))
                    .catch(() => {
                      new Notification(title, { body });
                    });
                } else {
                  new Notification(title, { body });
                }
              }
            }
            if (isReconnectingRef.current) {
              replayCount += 1;
              setReplayedNotice(`Caught up +${replayCount} missed ball(s) from seq #${since}`);
            }

            setBalls((prev) => {
              if (prev.some((b) => b.seq === incoming.seq)) return prev;
              return [...prev, incoming];
            });

            if (isBrandNew || isReconnectingRef.current) {
              scheduleRefresh(targetId, token);
            }
          } else if (msg.type === 'commentary' && typeof msg.seq === 'number' && msg.commentary) {
            setBalls((prev) =>
              prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary! } : b))
            );
          } else if (msg.type === 'chat' && msg.message) {
            const chatMsg = msg.message;
            setChatMessages((prev) =>
              prev.some((m) => m.id === chatMsg.id) ? prev : [...prev.slice(-49), chatMsg]
            );
          } else if (msg.type === 'reaction') {
            const rx = msg as unknown as CrowdReaction;
            setReactions((prev) => [...prev.slice(-15), rx]);
          } else if (msg.type === 'world_scores' && Array.isArray(msg.scores)) {
            setWorldScores(msg.scores as LiveWorldScore[]);
          } else if (
            msg.type === 'prediction_scored' ||
            msg.type === 'summary' ||
            msg.type === 'match_update'
          ) {
            scheduleRefresh(targetId, token);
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
    [playSegments, scheduleRefresh, token]
  );

  useEffect(() => {
    if (!matchId || wsReadyMatchId !== matchId) return;
    intentionalDropRef.current = false;
    isReconnectingRef.current = false;
    connectWebSocket(matchId);
    return () => {
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [matchId, wsReadyMatchId, connectWebSocket]);

  function triggerNetworkDropDemo() {
    if (dropCountdown > 0 || !matchId) return;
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
    if (matchId) await refreshMatchAndLists(matchId, res.token);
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
    if (!token || !matchId) return;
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
    if (!token || !matchId) return;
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

  async function handleToggleReplay(action: 'start' | 'stop') {
    if (!matchId) return;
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
      if (matchId) await refreshMatchAndLists(matchId, token);
    } finally {
      setSyncingFeeds(false);
    }
  }

  async function handleSubmitPrediction(innings: number, over: number, bucket: Bucket) {
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    if (!matchId) return;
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
    if (!matchId) return;
    await apiRequest(`/api/matches/${matchId}/chat`, {
      method: 'POST',
      token,
      body: { text },
    });
  }

  async function handleSendReaction(reaction: CrowdReaction['reaction']) {
    if (!matchId) return;
    await apiRequest(`/api/matches/${matchId}/react`, {
      method: 'POST',
      body: { reaction, userName: user?.name || 'Stadium Fan' },
    });
  }

  async function handleAsk(question: string): Promise<AskResponse> {
    if (!matchId) throw new Error('No active match selected');
    return apiRequest<AskResponse>(`/api/matches/${matchId}/ask`, {
      method: 'POST',
      body: { question },
    });
  }

  async function handleToggleWicketAlerts() {
    if (wicketAlerts) {
      setWicketAlerts(false);
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      setWicketAlerts(true);
      return;
    }
    const perm = await Notification.requestPermission().catch(() => 'denied' as NotificationPermission);
    if (perm === 'granted') {
      setWicketAlerts(true);
    }
  }

  function openPlayerProfile(name: string) {
    setSelectedPlayer(name);
    setPlayerModalOpen(true);
  }

  const latestBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const currentSeq = (matchId ? seqByMatchRef.current[matchId] : undefined) ?? match?.lastSeq ?? 0;

  return (
    <div
      ref={stageRef}
      className={
        studioView === 'home'
          ? 'min-h-screen w-full bg-[#0B1014]'
          : 'mx-auto max-w-[1440px] px-4 pb-14 pt-4 sm:px-6'
      }
    >
      {/* Unified Dark Top Navigation Bar */}
      <header
        className={
          studioView === 'home'
            ? 'sticky top-0 z-30 flex w-full flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0E0F12]/90 px-4 py-3 text-white backdrop-blur-md sm:px-6'
            : 'bento-surface sticky top-3 z-30 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5'
        }
      >
        <button
          type="button"
          onClick={() => setStudioView('home')}
          className="flex shrink-0 items-center gap-2.5 text-left transition hover:opacity-85"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-[4px] bg-white text-[11px] font-extrabold tracking-tight text-[#0E0F12]">
            KB
          </div>
          <span className="text-sm font-extrabold uppercase tracking-[0.12em] text-white">
            Krikbuzz
          </span>
          <span className="font-sans text-sm font-bold text-red-400">क्रिकबज़</span>
        </button>

        {/* Clean Underline Navigation */}
        <nav
          aria-label="Primary studio navigation"
          className="order-3 flex w-full items-center gap-5 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:pb-0"
        >
          {[
            { id: 'home' as StudioView, label: 'Home' },
            { id: 'centre' as StudioView, label: 'Match Centre' },
            { id: 'squads' as StudioView, label: 'Squads' },
            { id: 'exchange' as StudioView, label: 'Exchange' },
            { id: 'fantasy' as StudioView, label: 'Fantasy XI' },
            { id: 'analytics' as StudioView, label: 'Analytics' },
            { id: 'players' as StudioView, label: 'Players' },
          ].map((v) => {
            const active = studioView === v.id;
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStudioView(v.id)}
                className={`relative shrink-0 py-1.5 text-[12.5px] font-semibold transition ${
                  active
                    ? 'text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-floodlight'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {v.label}
              </button>
            );
          })}
        </nav>

        {/* Minimal Right Controls */}
        <div className="order-2 flex shrink-0 items-center gap-2 lg:order-3">
          <div
            role="status"
            aria-atomic="true"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold tabular-nums transition ${
              wsStatus === 'live'
                ? 'border-floodlight/40 bg-floodlight/10 text-floodlight'
                : wsStatus === 'dropped'
                ? 'border-boundary/40 bg-boundary/10 text-boundary'
                : 'border-wicket/40 bg-wicket/10 text-red-200'
            }`}
          >
            {wsStatus === 'live' ? (
              <Radio className="h-3 w-3 animate-pulse" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            <span className="hidden sm:inline">
              {wsStatus === 'live' &&
                (match?.status === 'active' && studioView !== 'home'
                  ? `LIVE · #${currentSeq}`
                  : 'Connected')}
              {wsStatus === 'connecting' && 'Connecting'}
              {wsStatus === 'dropped' && `Retry ${dropCountdown}s`}
              {wsStatus === 'offline' && (offlineMode ? 'Offline' : 'Retry')}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleToggleWicketAlerts()}
            aria-label="Toggle wicket alerts"
            title="Enable browser push notifications for live wickets"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${
              wicketAlerts
                ? 'border-wicket/50 bg-wicket/15 text-red-200'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            {wicketAlerts ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          </button>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => setNewMatchModalOpen(true)}
              aria-label="Create new match"
              title="Create new official match"
              className="inline-flex h-8 items-center gap-1 rounded-full border border-boundary/40 bg-boundary/15 px-2.5 text-xs font-semibold text-boundary hover:bg-boundary/25"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">New</span>
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-2.5 pr-1 text-xs">
              <span className="max-w-[90px] truncate font-medium text-white">{user.name}</span>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
                className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-zinc-200"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
          )}
        </div>
      </header>

      {studioView === 'home' ? (
        <HomeShowcase
          featuredMatch={
            match && match.source === 'cricsheet'
              ? match
              : matches.find((m) => m.source === 'cricsheet') || match || matches[0] || null
          }
          matches={matches}
          worldScores={worldScores}
          hasDemoSim={hasDemoSim}
          onEnterView={(view, targetId) => {
            if (targetId && targetId !== matchId) {
              setMatchId(targetId);
            }
            setStudioView(view);
          }}
          onOpenHighlightsAudio={(targetId) => {
            if (targetId && targetId !== matchId) {
              setMatchId(targetId);
            }
            setStudioView('centre');
            setTimeout(() => startBroadcast('highlights'), 450);
          }}
          onSelectPlayer={openPlayerProfile}
        />
      ) : (
      <>
      {/* Compact Single-Row Match Switcher & Optional World Ticker */}
      <section aria-label="Match switcher" className="mb-4 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="quick-match-select"
            name="quickMatchSelect"
            aria-label="Switch match"
            value={matchId || ''}
            onChange={(e) => setMatchId(e.target.value)}
            className="min-w-[240px] flex-1 cursor-pointer rounded-xl border border-white/15 bg-stadium/95 px-3.5 py-2 text-xs font-semibold text-white transition hover:border-floodlight/50 sm:max-w-md"
          >
            {hasDemoSim && (
              <option value="demo">
                ● LIVE SIM · Chennai Titans vs Mumbai Strikers · BLITZ
              </option>
            )}
            {matches.map((m) => {
              const prefix =
                m.status === 'active'
                  ? '● LIVE · '
                  : m.status === 'upcoming'
                  ? 'UPCOMING · '
                  : 'FINAL · ';
              return (
                <option key={m.id} value={m.id}>
                  {prefix}
                  {m.title} · {m.format}
                </option>
              );
            })}
          </select>

          <button
            type="button"
            aria-pressed={showWorldTicker}
            onClick={() => setShowWorldTicker((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
              showWorldTicker
                ? 'border-floodlight/50 bg-floodlight/15 text-floodlight'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            World ({worldScores.length})
          </button>

          <button
            type="button"
            aria-pressed={showAllMatches}
            onClick={() => setShowAllMatches((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
              showAllMatches
                ? 'border-floodlight/50 bg-floodlight/15 text-floodlight'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            All ({matches.length})
          </button>

          <button
            type="button"
            disabled={syncingFeeds}
            onClick={() => void handleSyncWorldFeeds()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-floodlight/40 hover:text-floodlight disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${syncingFeeds ? 'animate-spin' : ''}`} />
            {syncingFeeds ? 'Syncing' : 'Sync'}
          </button>

          {hasDemoSim && (
            <button
              type="button"
              onClick={() => setMatchId('demo')}
              title="Open the always-live 2.5s simulator match (id: demo)"
              className={`ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                matchId === 'demo'
                  ? 'border-boundary bg-boundary/20 text-boundary'
                  : 'border-boundary/30 bg-boundary/10 text-boundary/90 hover:bg-boundary/20'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Live Sim
            </button>
          )}
        </div>

        {showWorldTicker && (
          <div className="bento-surface flex items-center gap-2 overflow-x-auto rounded-xl px-3.5 py-2">
            {worldScores.length === 0 ? (
              <span className="text-[11px] text-slate-400">
                Polling static.cricinfo.com live scores…
              </span>
            ) : (
              worldScores.map((ws) => {
                const targetMatchId = `cricinfo-${ws.matchId}`;
                const isSelected = matchId === targetMatchId;
                return (
                  <div
                    key={ws.matchId}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition ${
                      isSelected
                        ? 'border-floodlight/60 bg-floodlight/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setMatchId(targetMatchId)}
                      className="inline-flex cursor-pointer items-center gap-2 text-left"
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          ws.isLive
                            ? 'animate-pulse bg-floodlight'
                            : ws.isEnded
                            ? 'bg-boundary'
                            : 'bg-slate-400'
                        }`}
                      />
                      <span className="max-w-[200px] truncate whitespace-nowrap font-medium">
                        {ws.title}
                      </span>
                    </button>
                    <a
                      href={ws.link}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${ws.title} on ESPNcricinfo`}
                      className="shrink-0 pl-0.5 text-slate-400 hover:text-floodlight"
                    >
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                );
              })
            )}
          </div>
        )}

        {showAllMatches && (
          <div aria-label="All matches" className="flex gap-2.5 overflow-x-auto pb-1">
            {matches.map((m) => {
              const selected = m.id === matchId;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setMatchId(m.id);
                    setShowAllMatches(false);
                  }}
                  className={`group relative min-w-[220px] shrink-0 rounded-xl border px-3.5 py-2.5 text-left transition duration-200 hover:-translate-y-0.5 ${
                    selected
                      ? 'border-floodlight/60 bg-floodlight/10 shadow-[0_12px_30px_-12px_rgba(180,245,58,0.35)]'
                      : 'bento-surface hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-semibold uppercase tracking-wider">
                    <span
                      className={
                        m.status === 'active'
                          ? 'text-floodlight'
                          : m.status === 'completed'
                          ? 'text-boundary'
                          : 'text-slate-400'
                      }
                    >
                      {m.status === 'active'
                        ? '● LIVE'
                        : m.status === 'completed'
                        ? 'ENDED'
                        : m.status.toUpperCase()}{' '}
                      · {m.format}
                    </span>
                    <span className="text-slate-400">
                      {m.source === 'cricsheet' ? `${m.lastSeq}b` : m.format}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-semibold text-white group-hover:text-floodlight">
                    {m.title}
                  </p>
                  <p className="mt-0.5 font-display text-lg font-bold tracking-tight text-slate-200 tabular-nums">
                    {m.status === 'upcoming'
                      ? 'Toss pending'
                      : `${m.runs}/${m.wickets} (${m.overs} ov)`}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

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
          recentBalls={balls}
          latestBall={latestBall}
          isAdmin={user?.role === 'admin'}
          audioEnabled={audioEnabled}
          broadcastMode={broadcastMode}
          onChangeBroadcastMode={(mode) => {
            setBroadcastMode(mode);
            if (audioEnabled) {
              startBroadcast(mode);
            }
          }}
          isSpeaking={isSpeaking}
          audioNote={audioNote}
          voices={BROADCAST_VOICES}
          selectedVoice={selectedVoiceName}
          onSelectVoice={setSelectedVoiceName}
          onToggleAudio={handleToggleAudio}
          onSelectPlayer={openPlayerProfile}
          onSimulate={handleSimulate}
          onStartMatch={handleStartMatch}
          onToggleReplay={handleToggleReplay}
          simulating={simulating}
        />
      ) : (
        <div className="h-44 animate-pulse rounded-2xl border border-white/10 bg-stadium/70" />
      )}

      {studioView === 'squads' && match ? (
        <main key="view-squads" className="panel-enter mt-5">
          <SquadPanel
            match={match}
            scorecard={scorecard}
            balls={balls}
            allMatches={matches}
            onSelectPlayer={openPlayerProfile}
            onSelectMatch={(id) => setMatchId(id)}
          />
        </main>
      ) : studioView === 'exchange' && match ? (
        <main key="view-exchange" className="panel-enter mt-5">
          <ExchangePanel
            match={match}
            user={user}
            token={token}
            refreshSignal={liveRefreshSignal}
            onRequireAuth={() => setAuthModalOpen(true)}
            onSwitchToDemo={() => setMatchId('demo')}
            onStartReplay={() => handleToggleReplay('start')}
          />
        </main>
      ) : studioView === 'fantasy' && match ? (
        <main key="view-fantasy" className="panel-enter mt-5">
          <FantasyPanel
            match={match}
            user={user}
            token={token}
            refreshSignal={liveRefreshSignal}
            onRequireAuth={() => setAuthModalOpen(true)}
            onSelectPlayer={openPlayerProfile}
          />
        </main>
      ) : studioView === 'analytics' && match ? (
        <main key="view-analytics" className="panel-enter mt-5">
          <MatchAnalyticsView
            match={match}
            scorecard={scorecard}
            balls={balls}
            onSelectPlayer={openPlayerProfile}
            onSpeakOver={(fromSeq) => {
              setStudioView('centre');
              startBroadcast('full', fromSeq);
            }}
          />
        </main>
      ) : studioView === 'players' ? (
        <main key="view-players" className="panel-enter mt-5">
          <PlayerStatsHub onSelectPlayer={openPlayerProfile} />
        </main>
      ) : (
        <>
      {/* Mobile Navigation Tabs (< lg) */}
      <nav
        aria-label="Match sections"
        className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-stadium/90 p-1.5 sm:grid-cols-6 lg:hidden"
      >
        {[
          { id: 'scorecard' as MobileTab, label: 'Card/Stats', icon: BarChart3 },
          { id: 'feed' as MobileTab, label: 'Feed', icon: Activity },
          { id: 'predict' as MobileTab, label: 'Predict', icon: Target },
          { id: 'chat' as MobileTab, label: 'Chat', icon: MessageSquare },
          { id: 'ask' as MobileTab, label: 'Ask', icon: Shield },
          { id: 'whatif' as MobileTab, label: 'What-If', icon: Sliders },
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

      {/* Spacious 2-Column Broadcast Layout (67% wide stage + 33% sticky fan rail) */}
      <main className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Wide Primary Stage */}
        <section
          data-bento-reveal
          className={`lg:col-span-8 ${
            mobileTab === 'scorecard' || mobileTab === 'feed' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Clean Underlined Stage Tabs */}
          <div className="mb-4 flex items-center gap-6 border-b border-white/10">
            {[
              { id: 'scorecard' as const, label: 'Scorecard & Stats', icon: BarChart3 },
              { id: 'feed' as const, label: 'Live Commentary', icon: Activity },
              { id: 'squads' as const, label: 'Squads & XI', icon: Shield },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = centreStageTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setCentreStageTab(tab.id);
                    if (tab.id === 'scorecard' || tab.id === 'feed') {
                      setMobileTab(tab.id);
                    }
                  }}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 pb-3 text-xs font-bold uppercase tracking-wider transition sm:text-[13px] ${
                    active
                      ? 'border-floodlight text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-floodlight' : ''}`} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div key={centreStageTab} className="panel-enter">
          {centreStageTab === 'scorecard' && (
            <ScorecardPanel
              scorecard={scorecard}
              balls={balls}
              onSelectPlayer={openPlayerProfile}
              onOpenPlayersDirectory={() => {
                setSelectedPlayer(null);
                setPlayerModalOpen(true);
              }}
            />
          )}

          {centreStageTab === 'feed' && (
            <BallFeed
              balls={balls}
              highlights={match?.highlights || []}
              loading={loading}
              broadcastStatus={broadcastStatus}
              crowdFx={crowdFx}
              onToggleCrowdFx={() => {
                const next = !crowdFx;
                setCrowdFx(next);
                stadiumAudio.setEnabled(next);
                if (next && audioEnabled) stadiumAudio.startAmbience();
              }}
              onStartBroadcast={(mode, fromSeq) => startBroadcast(mode, fromSeq)}
              onStopBroadcast={() => {
                stopAllSpeech();
                setAudioEnabled(false);
              }}
              onStepBroadcast={stepBroadcastCue}
              onJumpInnings={jumpToBroadcastInnings}
              onSelectPlayer={openPlayerProfile}
              onSpeakBall={(ball) =>
                playSegments(
                  buildHumanBallSegments(ball, match),
                  true,
                  `Inn ${ball.innings} · ${ball.over - 1}.${ball.ballInOver}`,
                  ball.seq
                )
              }
            />
          )}

          {centreStageTab === 'squads' && match && (
            <SquadPanel
              match={match}
              scorecard={scorecard}
              balls={balls}
              allMatches={matches}
              compact
              onSelectPlayer={openPlayerProfile}
              onSelectMatch={(id) => setMatchId(id)}
            />
          )}
          </div>
        </section>

        {/* Right Sticky Interactive Rail */}
        <aside data-bento-reveal className="lg:sticky lg:top-20 lg:col-span-4 lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto lg:pr-1">
          <div className="mb-4 hidden items-center justify-between border-b border-white/10 lg:flex">
            {[
              { id: 'predict' as ArenaTab, label: 'Predict', icon: Target },
              { id: 'chat' as ArenaTab, label: 'Chat', icon: MessageSquare },
              { id: 'ask' as ArenaTab, label: 'Ask', icon: Shield },
              { id: 'whatif' as ArenaTab, label: 'What-If', icon: Sliders },
            ].map((t) => {
              const Icon = t.icon;
              const active = arenaTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setArenaTab(t.id)}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 border-b-2 pb-3 text-[11px] font-bold uppercase tracking-wider transition ${
                    active
                      ? 'border-floodlight text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-floodlight' : ''}`} />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-4">
            <div
              className={`${mobileTab === 'predict' ? 'block lg:hidden' : 'hidden'} ${
                arenaTab === 'predict' || arenaTab === 'all' ? 'lg:block' : ''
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
                  onSwitchToDemo={() => setMatchId('demo')}
                  onStartReplay={() => handleToggleReplay('start')}
                />
              )}
            </div>

            <div
              className={`${mobileTab === 'ask' ? 'block lg:hidden' : 'hidden'} ${
                arenaTab === 'ask' ? 'lg:block' : ''
              }`}
            >
              <AskPanel onAsk={handleAsk} />
            </div>

            <div
              className={`${mobileTab === 'chat' ? 'block lg:hidden' : 'hidden'} ${
                arenaTab === 'chat' ? 'lg:block' : ''
              }`}
            >
              <ChatPanel
                user={user}
                messages={chatMessages}
                reactions={reactions}
                onSendMessage={handleSendChat}
                onSendReaction={handleSendReaction}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            </div>

            <div
              className={`${mobileTab === 'whatif' ? 'block lg:hidden' : 'hidden'} ${
                arenaTab === 'whatif' ? 'lg:block' : ''
              }`}
            >
              {match && <WhatIfLab match={match} />}
            </div>
          </div>
        </aside>
      </main>
        </>
      )}
      </>
      )}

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

      <PlayerModal
        playerName={selectedPlayer}
        open={playerModalOpen}
        onClose={() => setPlayerModalOpen(false)}
        onSelectPlayer={openPlayerProfile}
      />
    </div>
  );
}
