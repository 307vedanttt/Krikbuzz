'use client';

import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { MatchFormat } from '@/lib/api';

interface NewMatchModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    teamA: string;
    teamB: string;
    venue: string;
    format: MatchFormat;
    startImmediately: boolean;
  }) => Promise<void>;
}

export function NewMatchModal({ open, onClose, onCreate }: NewMatchModalProps) {
  const [teamA, setTeamA] = useState('');
  const [teamB, setTeamB] = useState('');
  const [venue, setVenue] = useState('');
  const [format, setFormat] = useState<MatchFormat>('T20');
  const [startImmediately, setStartImmediately] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await onCreate({ teamA, teamB, venue, format, startImmediately });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create match');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create new match"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-stadium p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Create Official Match</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="new-match-team-a" className="mb-1 block text-xs text-slate-300">Batting First (Team A)</label>
              <input
                id="new-match-team-a"
                name="teamA"
                type="text"
                required
                value={teamA}
                onChange={(e) => setTeamA(e.target.value)}
                placeholder="Team A"
                className="w-full rounded-xl border border-white/15 bg-obsidian px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-floodlight focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-match-team-b" className="mb-1 block text-xs text-slate-300">Bowling First (Team B)</label>
              <input
                id="new-match-team-b"
                name="teamB"
                type="text"
                required
                value={teamB}
                onChange={(e) => setTeamB(e.target.value)}
                placeholder="Team B"
                className="w-full rounded-xl border border-white/15 bg-obsidian px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-floodlight focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="new-match-venue" className="mb-1 block text-xs text-slate-300">Stadium / Venue</label>
            <input
              id="new-match-venue"
              name="venue"
              type="text"
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Stadium, City"
              className="w-full rounded-xl border border-white/15 bg-obsidian px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-floodlight focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">Format</label>
            <div className="grid grid-cols-4 gap-2">
              {(['T20', 'ODI', 'T10', 'BLITZ'] as MatchFormat[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={`rounded-xl border py-2 font-mono text-xs font-bold transition ${
                    format === f
                      ? 'border-floodlight bg-floodlight text-obsidian'
                      : 'border-white/15 bg-obsidian text-slate-300 hover:border-white/30'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              id="new-match-start-live"
              name="startImmediately"
              type="checkbox"
              checked={startImmediately}
              onChange={(e) => setStartImmediately(e.target.checked)}
              className="rounded border-white/20 bg-obsidian text-floodlight"
            />
            Start match as LIVE immediately
          </label>

          {error && <p className="text-xs text-wicket">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-floodlight py-2.5 text-sm font-bold text-obsidian transition hover:brightness-110 disabled:opacity-50"
          >
            {loading ? 'Creating…' : 'Create & Open Match'}
          </button>
        </form>
      </div>
    </div>
  );
}
