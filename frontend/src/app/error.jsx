'use client';

import Link from 'next/link';

export default function GlobalError({ error, reset }) {
  return (
    <main className="min-h-screen bg-[#F2F4F1] text-[#14191F] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-lg border border-[#14191F]/20 bg-[#F7F3EA] p-8">
        <div className="h-1 w-full bg-[#AD1049] mb-6" />
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#AD1049] mb-3">
          Match Centre Recovery
        </p>
        <h1 className="font-display text-4xl font-bold uppercase tracking-tight leading-none mb-4">
          Something interrupted the feed.
        </h1>
        <p className="text-sm text-[#3D2817]/80 leading-relaxed mb-6">
          {error?.message || 'An unexpected client error occurred while rendering this view.'}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="bg-[#14191F] text-[#F2F4F1] px-5 py-2.5 font-mono text-xs uppercase tracking-[0.16em] hover:bg-[#AD1049] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#AD1049] focus-visible:ring-offset-2"
          >
            Try again
          </button>
          <Link
            href="/"
            className="border border-[#14191F]/30 px-5 py-2.5 font-mono text-xs uppercase tracking-[0.16em] text-[#14191F] hover:border-[#14191F] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#AD1049] focus-visible:ring-offset-2"
          >
            Return home
          </Link>
        </div>
      </div>
    </main>
  );
}
