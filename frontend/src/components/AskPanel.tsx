'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Mic, MicOff, Sparkles } from 'lucide-react';
import type { AskResponse } from '@/lib/api';

interface AskPanelProps {
  onAsk: (question: string) => Promise<AskResponse>;
}

const SAMPLE_QUESTIONS = [
  'Who is the top scorer?',
  'What is the required run rate?',
  'What is the win probability?',
  'What is the weather forecast tomorrow?',
];

export function AskPanel({ onAsk }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submitQuestion(qText: string) {
    const clean = qText.trim();
    if (!clean) return;
    setQuestion(clean);
    setLoading(true);
    setError(null);
    try {
      const res = await onAsk(clean);
      setResult(res);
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

  return (
    <div className="rounded-2xl border border-white/10 bg-stadium/80 p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-4 w-4 text-floodlight" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Ask the Match
          </h3>
        </div>
        <span className="rounded-full border border-floodlight/30 bg-floodlight/10 px-2 py-0.5 text-[10px] font-medium text-floodlight">
          Zero-Hallucination DB Grounded
        </span>
      </div>

      <p className="text-xs text-slate-400">
        Answers strictly from stored deliveries. Unrecorded topics are refused honestly.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {SAMPLE_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void submitQuestion(q)}
            className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-floodlight/40 hover:text-white"
          >
            {q}
          </button>
        ))}
      </div>

      <form onSubmit={handleForm} className="mt-3 flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about scorers, bowlers, sixes, target…"
          aria-label="Ask the match question"
          className="min-w-0 flex-1 rounded-xl border border-white/15 bg-obsidian/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-floodlight focus:outline-none"
        />
        <button
          type="button"
          onClick={handleVoice}
          aria-label="Voice Ask"
          title="Voice Ask the Match"
          className={`rounded-xl border px-2.5 py-2 transition ${
            listening
              ? 'border-wicket bg-wicket/20 text-wicket'
              : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/30'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-floodlight px-3.5 py-2 text-xs font-semibold text-obsidian transition hover:brightness-110 disabled:opacity-50"
        >
          {loading ? '…' : 'Ask'}
        </button>
      </form>

      {error && <p className="mt-2.5 text-xs text-wicket">{error}</p>}

      {result && (
        <div className="mt-3 space-y-2 rounded-xl border border-white/10 bg-obsidian/70 p-3">
          <p className="text-sm text-white">{result.answer}</p>
          <div className="border-t border-white/10 pt-2">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-floodlight">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Grounded Facts ({result.source})
            </p>
            <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-400">
              {result.groundedFacts.slice(0, 5).map((f, idx) => (
                <li key={idx}>• {f}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
