'use client';

import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { AuthUser } from '@/lib/api';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuth: (mode: 'login' | 'signup', payload: { email: string; password: string; name?: string }) => Promise<AuthUser>;
}

export function AuthModal({ open, onClose, onAuth }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await onAuth(mode, { email, password, name });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function quickDemoLogin(demoEmail: string, demoPassword: string) {
    setLoading(true);
    setError(null);
    try {
      await onAuth('login', { email: demoEmail, password: demoPassword });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in or Sign up"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-stadium p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            {mode === 'login' ? 'Sign In to Krikbuzz Live' : 'Create Fan Account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void quickDemoLogin('fan@krikbuzz.live', 'fan123')}
            className="rounded-xl border border-floodlight/30 bg-floodlight/10 px-3 py-2 text-xs font-semibold text-floodlight hover:bg-floodlight/20"
          >
            1-Click Demo Fan
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void quickDemoLogin('admin@krikbuzz.live', 'admin123')}
            className="rounded-xl border border-boundary/30 bg-boundary/10 px-3 py-2 text-xs font-semibold text-boundary hover:bg-boundary/20"
          >
            1-Click Demo Admin
          </button>
        </div>

        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="mb-1 block text-xs text-slate-300">Display Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Rohan"
                className="w-full rounded-xl border border-white/15 bg-obsidian px-3 py-2 text-sm text-white focus:border-floodlight focus:outline-none"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs text-slate-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@krikbuzz.live"
              className="w-full rounded-xl border border-white/15 bg-obsidian px-3 py-2 text-sm text-white focus:border-floodlight focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Password</label>
            <input
              type="password"
              required
              minLength={4}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/15 bg-obsidian px-3 py-2 text-sm text-white focus:border-floodlight focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-wicket">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-floodlight py-2.5 text-sm font-bold text-obsidian transition hover:brightness-110 disabled:opacity-50"
          >
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Sign Up'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'login' ? 'signup' : 'login');
            setError(null);
          }}
          className="mt-3 w-full text-center text-xs text-slate-400 hover:text-white"
        >
          {mode === 'login' ? 'Need an account? Sign up as a Fan' : 'Already registered? Sign in'}
        </button>
      </div>
    </div>
  );
}
