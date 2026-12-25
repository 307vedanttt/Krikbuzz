'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, Flame, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { AuthUser, ChatMessage, CrowdReaction } from '@/lib/api';
import { SpotlightCard } from './SpotlightCard';

interface ChatPanelProps {
  user: AuthUser | null;
  messages: ChatMessage[];
  reactions: CrowdReaction[];
  onSendMessage: (text: string) => Promise<void>;
  onSendReaction: (reaction: CrowdReaction['reaction']) => Promise<void>;
  onRequireAuth: () => void;
}

const REACTIONS: Array<{
  key: CrowdReaction['reaction'];
  emoji: string;
  label: string;
  cls: string;
  bubbleCls: string;
}> = [
  {
    key: 'SIX!',
    emoji: '🚀',
    label: 'SIX!',
    cls: 'border-floodlight/35 bg-floodlight/10 text-floodlight hover:bg-floodlight/20 hover:border-floodlight/60',
    bubbleCls: 'border-floodlight/60 bg-floodlight/20 text-floodlight',
  },
  {
    key: 'WICKET!',
    emoji: '💥',
    label: 'WKT!',
    cls: 'border-wicket/35 bg-wicket/10 text-red-200 hover:bg-wicket/20 hover:border-wicket/60',
    bubbleCls: 'border-wicket/60 bg-wicket/25 text-red-100',
  },
  {
    key: 'CLUTCH!',
    emoji: '🔥',
    label: 'FIRE',
    cls: 'border-boundary/35 bg-boundary/10 text-boundary hover:bg-boundary/20 hover:border-boundary/60',
    bubbleCls: 'border-boundary/60 bg-boundary/25 text-amber-100',
  },
  {
    key: 'THRILLER!',
    emoji: '⚡',
    label: 'HYPE',
    cls: 'border-sky-400/35 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 hover:border-sky-400/60',
    bubbleCls: 'border-sky-400/60 bg-sky-500/25 text-sky-100',
  },
];

const QUICK_CHANTS = [
  'What a shot! 🔥',
  'MASSIVE SIX! 🚀',
  'OUT!! What a ball 💥',
  'Game on! ⚡',
  'Pure class 👏',
];

const AVATAR_PALETTE = [
  'bg-floodlight/20 text-floodlight border-floodlight/40',
  'bg-sky-500/20 text-sky-300 border-sky-400/40',
  'bg-boundary/20 text-boundary border-boundary/40',
  'bg-rose-500/20 text-rose-300 border-rose-400/40',
  'bg-violet-500/20 text-violet-300 border-violet-400/40',
  'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
];

const NAME_COLOR_PALETTE = [
  'text-floodlight',
  'text-sky-300',
  'text-amber-300',
  'text-rose-300',
  'text-violet-300',
  'text-emerald-300',
];

function hashUser(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return h;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface FloatingBurst {
  id: number;
  emoji: string;
  label: string;
  rightPct: number;
  cls: string;
}

export function ChatPanel({
  user,
  messages,
  reactions,
  onSendMessage,
  onSendReaction,
  onRequireAuth,
}: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);
  const [showJumpBtn, setShowJumpBtn] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const lastRxCountRef = useRef<number>(reactions.length);
  const localBurstIdRef = useRef<number>(1);
  const isNearBottomRef = useRef<boolean>(true);

  function spawnBurst(reactionKey: CrowdReaction['reaction']) {
    const meta = REACTIONS.find((r) => r.key === reactionKey) || REACTIONS[0];
    const id = localBurstIdRef.current++;
    const rightPct = 8 + Math.random() * 28;
    setBursts((prev) => [
      ...prev.slice(-10),
      { id, emoji: meta.emoji, label: meta.label, rightPct, cls: meta.bubbleCls },
    ]);
    setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 2200);
  }

  // Float bursts when new crowd reactions arrive over WebSocket
  useEffect(() => {
    if (reactions.length > lastRxCountRef.current) {
      const latest = reactions.slice(lastRxCountRef.current).slice(-3);
      for (const rx of latest) {
        spawnBurst(rx.reaction);
      }
    }
    lastRxCountRef.current = reactions.length;
  }, [reactions]);

  // Smooth auto-scroll when near bottom
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      setShowJumpBtn(false);
    } else if (messages.length > 0) {
      setShowJumpBtn(true);
    }
  }, [messages.length]);

  function handleScroll() {
    const el = listRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance < 64;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) setShowJumpBtn(false);
  }

  function jumpToLatest() {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    isNearBottomRef.current = true;
    setShowJumpBtn(false);
  }

  async function sendCleanMessage(raw: string) {
    if (!user) {
      onRequireAuth();
      return;
    }
    const clean = raw.trim();
    if (!clean) return;

    setSending(true);
    setErrorMsg(null);
    try {
      await onSendMessage(clean);
      setText('');
      isNearBottomRef.current = true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await sendCleanMessage(text);
  }

  async function handleReactionClick(key: CrowdReaction['reaction']) {
    spawnBurst(key);
    try {
      await onSendReaction(key);
    } catch {
      // Keep local burst feeling instant
    }
  }

  const hypePct = Math.min(100, 18 + messages.length * 4 + reactions.length * 9);

  return (
    <SpotlightCard className="relative flex flex-col overflow-hidden p-0">
      {/* JioHotstar Watch-Party Header */}
      <div className="border-b border-white/[0.08] bg-white/[0.02] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-wicket shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
            <h3 className="font-display text-base font-extrabold uppercase tracking-wider text-white">
              Live Chat
            </h3>
            <span className="rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-300 tabular-nums">
              {messages.length}
            </span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
            <ShieldCheck className="h-3 w-3" /> Safe
          </span>
        </div>

        {/* Integrated Compact Hype Meter */}
        <div className="mt-2.5 flex items-center gap-2.5">
          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-boundary">
            <Flame className="h-3 w-3" /> {hypePct}%
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 via-boundary to-floodlight transition-all duration-500"
              style={{ width: `${hypePct}%` }}
            />
          </div>
          <span className="shrink-0 font-mono text-[9px] text-slate-500">5/10s</span>
        </div>
      </div>

      {/* Live Stream Messages + Floating Reaction Overlay */}
      <div className="relative">
        {/* Floating Reaction Bursts */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-2 top-0 z-10 overflow-hidden"
        >
          {bursts.map((b) => (
            <div
              key={b.id}
              style={{ right: `${b.rightPct}%` }}
              className={`hotstar-float absolute bottom-0 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-extrabold shadow-lg backdrop-blur-md ${b.cls}`}
            >
              <span>{b.emoji}</span>
              <span>{b.label}</span>
            </div>
          ))}
        </div>

        <div
          ref={listRef}
          onScroll={handleScroll}
          className="h-[320px] space-y-0.5 overflow-y-auto px-3 py-2.5"
        >
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <Flame className="h-6 w-6 text-floodlight/60" />
              <p className="text-xs font-medium text-slate-300">No messages yet</p>
              <p className="max-w-[210px] text-[11px] text-slate-500">
                Start the conversation or send a reaction below.
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const idx = hashUser(m.userName) % AVATAR_PALETTE.length;
              const isAdmin = m.userRole === 'admin';
              return (
                <div
                  key={m.id}
                  className="group flex items-start gap-2.5 rounded-xl px-2 py-1.5 transition hover:bg-white/[0.04]"
                >
                  <div
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[9px] font-bold ${
                      isAdmin
                        ? 'border-boundary/60 bg-boundary/20 text-boundary'
                        : AVATAR_PALETTE[idx]
                    }`}
                  >
                    {getInitials(m.userName)}
                  </div>
                  <div className="min-w-0 flex-1 text-[12.5px] leading-snug">
                    <span
                      className={`mr-1.5 font-semibold ${
                        isAdmin ? 'text-boundary' : NAME_COLOR_PALETTE[idx]
                      }`}
                    >
                      {m.userName}
                    </span>
                    {isAdmin && (
                      <span className="mr-1.5 rounded bg-boundary/20 px-1 py-0.5 align-middle font-mono text-[8px] font-bold uppercase text-boundary">
                        HOST
                      </span>
                    )}
                    <span className="break-words text-slate-200">{m.text}</span>
                    <span className="ml-1.5 hidden font-mono text-[9px] text-slate-500 group-hover:inline">
                      {new Date(m.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Scroll-to-latest Pill */}
        {showJumpBtn && (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-floodlight/50 bg-obsidian/95 px-3 py-1 font-mono text-[10px] font-bold text-floodlight shadow-lg backdrop-blur-md transition hover:bg-floodlight hover:text-void"
          >
            <ArrowDown className="h-3 w-3" /> New messages
          </button>
        )}
      </div>

      {/* Bottom Controls: 1-Tap Reactions + Quick Chants + Pill Composer */}
      <div className="space-y-2 border-t border-white/[0.08] bg-white/[0.02] px-3 pb-3 pt-2.5">
        {/* Hotstar-style 1-tap reaction bar */}
        <div className="grid grid-cols-4 gap-1.5">
          {REACTIONS.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => void handleReactionClick(r.key)}
              className={`inline-flex items-center justify-center gap-1 rounded-full border py-1 font-mono text-[10px] font-bold transition active:scale-95 ${r.cls}`}
            >
              <span>{r.emoji}</span>
              <span>{r.label}</span>
            </button>
          ))}
        </div>

        {/* Quick-send fan chant chips */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {QUICK_CHANTS.map((chant) => (
            <button
              key={chant}
              type="button"
              disabled={sending}
              onClick={() => void sendCleanMessage(chant)}
              className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10.5px] font-medium text-slate-300 transition hover:border-floodlight/40 hover:bg-floodlight/10 hover:text-white disabled:opacity-50"
            >
              {chant}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-wicket/40 bg-wicket/10 px-3 py-2 text-[11px] text-red-200"
          >
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-wicket" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              id="fan-chat-input"
              name="chatMessage"
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={user ? 'Say something live…' : 'Sign in to join live chat'}
              maxLength={280}
              aria-label="Fan chat message"
              className="w-full rounded-full border border-white/15 bg-obsidian/90 py-2 pl-4 pr-10 text-xs text-white placeholder:text-slate-500 transition focus:border-floodlight focus:outline-none"
            />
            {text.length > 220 && (
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[9px] text-slate-400">
                {280 - text.length}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={sending}
            aria-label="Send message"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-obsidian transition hover:bg-zinc-200 active:scale-95 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </SpotlightCard>
  );
}
