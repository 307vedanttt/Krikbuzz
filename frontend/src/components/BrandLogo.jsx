'use client';

export function BrandMark({ className = 'h-8 w-8' }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Stadium boundary frame */}
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#0E0F12" />
      <ellipse
        cx="32"
        cy="34"
        rx="24"
        ry="21"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.5"
      />
      {/* 22-yard pitch strip at center */}
      <rect
        x="27.5"
        y="19"
        width="9"
        height="30"
        rx="2"
        fill="#15171C"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.2"
      />
      {/* Crease lines */}
      <line x1="25" y1="24" x2="39" y2="24" stroke="rgba(255,255,255,0.3)" strokeWidth="1.2" strokeLinecap="round" />
      <line x1="25" y1="44" x2="39" y2="44" stroke="rgba(255,255,255,0.3)" strokeWidth="1.2" strokeLinecap="round" />

      {/* Real-time WebSocket & audio commentary pulse rising into a sixer trajectory */}
      <path
        d="M8 38H18L22.5 28L28 43L33.5 23L38.5 34L48 16"
        stroke="#10B981"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Crimson cricket ball with seam at the peak of the live arc */}
      <circle cx="49" cy="15" r="7" fill="#EF4444" stroke="#0E0F12" strokeWidth="1.8" />
      <path
        d="M45 11.5C47.5 14 48.5 16 49 19.2"
        stroke="#FEE2E2"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeDasharray="1.8 1.8"
      />
    </svg>
  );
}

export function BrandLogo({ size = 'md', showHindi = true, tone = 'dark' }) {
  const markSize = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  const isLight = tone === 'light';
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark className={`${markSize} shrink-0`} />
      <span className="flex items-baseline gap-2">
        <span
          className={`text-sm font-extrabold uppercase tracking-[0.16em] ${
            isLight ? 'text-[#14191F]' : 'text-white'
          }`}
        >
          Krikbuzz
        </span>
        <span
          className={`rounded-[2px] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-widest ${
            isLight
              ? 'bg-[#AD1049]/10 text-[#AD1049]'
              : 'bg-emerald-500/15 text-emerald-400'
          }`}
        >
          Live
        </span>
        {showHindi && (
          <span
            className={`font-sans text-xs font-bold tracking-normal ${
              isLight ? 'text-[#7C2D12]' : 'text-red-400'
            }`}
          >
            क्रिकबज़
          </span>
        )}
      </span>
    </span>
  );
}
