'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, HelpCircle, Mic, MicOff, Send } from 'lucide-react';
import type { AskResponse } from '@/lib/api';
import { SpotlightCard } from './SpotlightCard';

interface AskPanelProps {
  onAsk: (question: string) => Promise<AskResponse>;
}

const SAMPLE_QUESTIONS = [
  'Who is the top scorer?',
  'What is the required run rate?',
  'What is the win probability?',
  'Who took the most wickets?',
  'What is the weather forecast tomorrow?',
];

export function AskPanel({ onAsk }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [history, setHistory] = useState<Array<{ q: string; res: AskResponse }>>([]);
  const [error, setError] = useState<string | null>(null);

  async function submitQuestion(qText: string) {
    const clean = qText.trim();
    if (!clean) return;
    setQuestion(clean);
    setLoading(true);
    setError(null);
    try {
      const res = await onAsk(clean);
      setHistory((prev) => [{ q: clean, res }, ...prev.slice(0, 4)]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to query match data');
    } finally {
      setLoading(false);
    }
  }

  function handleForm(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  function handleVoice() {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };

    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setError('Voice input is not supported in this browser — type your question below.');
      return;
    }

    const rec = new Rec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    setListening(true);
    setError(null);

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        void submitQuestion(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setError('Could not capture audio. Try typing your question.');
    };
    rec.onend = () => setListening(false);
    rec.start();
  }

  const latest = history[0] || null;
  const isRefusal = latest ? /don't have that information|cannot answer/i.test(latest.res.answer) : false;

  return (
    <SpotlightCard className="overflow-hidden p-0">
      {/* Header */}
      <div className="border-b border-white/[0.08] bg-white/[0.02] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-floodlight/15 text-floodlight">
              <HelpCircle className="h-3.5 w-3.5" />
            </span>
            <h3 className="font-display text-base font-extrabold uppercase tracking-wider text-white">
              Ask the Match
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-floodlight/30 bg-floodlight/10 px-2.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-floodlight">
            <CheckCircle2 className="h-3 w-3" /> Grounded
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
          Answers come strictly from recorded match deliveries.
        </p>
      </div>

      {/* Body */}
      <div className="space-y-3 p-4">
        {/* Sample Prompt Chips */}
        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void submitQuestion(q)}
              className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10.5px] font-medium text-slate-300 transition hover:border-floodlight/40 hover:bg-floodlight/10 hover:text-white disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Loading Shimmer */}
        {loading && (
          <div className="space-y-2 rounded-xl border border-floodlight/25 bg-floodlight/[0.05] p-3">
            <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-floodlight">
              <span className="h-2 w-2 animate-pulse rounded-full bg-floodlight" />
              Querying ball database…
            </div>
            <div className="h-2.5 w-4/5 animate-pulse rounded bg-white/10" />
            <div className="h-2.5 w-3/5 animate-pulse rounded bg-white/10" />
          </div>
        )}

        {/* Latest Grounded Answer Card */}
        {!loading && latest && (
          <div
            className={`space-y-2 rounded-xl border p-3.5 text-xs ${
              isRefusal
                ? 'border-boundary/35 bg-boundary/[0.07]'
                : 'border-floodlight/35 bg-floodlight/[0.07]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[10px] text-slate-400">
                Q: {latest.q}
              </span>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                  isRefusal
                    ? 'bg-boundary/20 text-boundary'
                    : 'bg-floodlight/20 text-floodlight'
                }`}
              >
                {isRefusal ? (
                  <>
                    <HelpCircle className="h-2.5 w-2.5" /> Not Recorded
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-2.5 w-2.5" /> Verified
                  </>
                )}
              </span>
            </div>
            <p className="text-[13px] leading-relaxed text-white">{latest.res.answer}</p>
          </div>
        )}

        {/* Recent Q&A History Pills */}
        {history.length > 1 && (
          <div className="space-y-1.5 border-t border-white/[0.06] pt-2.5">
            <p className="font-mono text-[9px] uppercase tracking-wider text-slate-500">
              Recent Questions
            </p>
            <div className="space-y-1">
              {history.slice(1).map((item, idx) => (
                <button
                  key={`${item.q}-${idx}`}
                  type="button"
                  onClick={() => void submitQuestion(item.q)}
                  className="block w-full truncate rounded-lg px-2 py-1 text-left text-[11px] text-slate-400 transition hover:bg-white/[0.04] hover:text-slate-200"
                >
                  ↺ {item.q}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-wicket/40 bg-wicket/10 px-3 py-2 text-[11px] text-red-200">
            {error}
          </p>
        )}

        {/* Sleek Pill Input + Voice Mic */}
        <form onSubmit={handleForm} className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleVoice}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title="Ask by voice"
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
              listening
                ? 'animate-pulse border-wicket bg-wicket/20 text-wicket shadow-[0_0_16px_rgba(239,68,68,0.5)]'
                : 'border-white/15 bg-white/[0.04] text-slate-300 hover:border-floodlight/50 hover:text-floodlight'
            }`}
          >
            {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          </button>

          <input
            id="ask-match-input"
            name="askQuestion"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={listening ? 'Listening… speak now' : 'Ask about runs, wickets, RR…'}
            aria-label="Ask the match question"
            className="min-w-0 flex-1 rounded-full border border-white/15 bg-obsidian/90 px-4 py-2 text-xs text-white placeholder:text-slate-500 transition focus:border-floodlight focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Submit question"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-obsidian transition hover:bg-zinc-200 active:scale-95 disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </SpotlightCard>
  );
}
