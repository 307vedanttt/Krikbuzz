'use client';

import { useState, type FormEvent } from 'react';
import { Send, ShieldAlert } from 'lucide-react';
import type { AuthUser, ChatMessage } from '@/lib/api';

interface ChatPanelProps {
  user: AuthUser | null;
  messages: ChatMessage[];
  onSendMessage: (text: string) => Promise<void>;
  onRequireAuth: () => void;
}

export function ChatPanel({ user, messages, onSendMessage, onRequireAuth }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;

    setSending(true);
    setErrorMsg(null);
    try {
      await onSendMessage(clean);
      setText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col rounded-2xl border border-white/10 bg-stadium/80 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
          Live Fan Chat
        </h3>
        <span className="text-[11px] text-slate-400">5 msg / 10s · AI moderated</span>
      </div>

      <div className="mb-3 max-h-72 min-h-[180px] space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-slate-400">
            Be the first fan in the match room!
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-floodlight">
                  {m.userName}
                  {m.userRole === 'admin' && (
                    <span className="ml-1.5 rounded bg-boundary/20 px-1.5 py-0.5 text-[10px] text-boundary">
                      ADMIN
                    </span>
                  )}
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="mt-1 text-slate-200">{m.text}</p>
            </div>
          ))
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-2.5 flex items-start gap-2 rounded-xl border border-wicket/40 bg-wicket/10 px-3 py-2 text-xs text-red-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-wicket" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Cheer on the chase…' : 'Sign in to join fan chat'}
          maxLength={280}
          aria-label="Fan chat message"
          className="min-w-0 flex-1 rounded-xl border border-white/15 bg-obsidian/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-floodlight focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-floodlight px-3.5 py-2 text-xs font-semibold text-obsidian transition hover:brightness-110 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Send
        </button>
      </form>
    </div>
  );
}
