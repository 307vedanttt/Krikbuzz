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
      {/* Chamfered dark stadium tile */}
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#0E0F12" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="13.25"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1.5"
      />

      {/* Left vertical stump + top bail */}
      <rect x="15" y="13" width="6.5" height="38" rx="2.5" fill="#F4F4F5" />
      <rect x="14" y="10.5" width="8.5" height="2.5" rx="1.25" fill="#10B981" />

      {/* Upper K stroke — angled bat-blade sweep */}
      <path
        d="M25.5 31L41.5 14.5C42.6 13.4 44.3 13.4 45.4 14.4L48.5 17.3C49.5 18.3 49.5 19.9 48.5 21L32.5 36.5L25.5 31Z"
        fill="#F4F4F5"
      />

      {/* Lower K stroke — emerald live-drive trajectory */}
      <path
        d="M31.5 29.5L49 45.8C50.1 46.8 50.1 48.5 49 49.5L45.8 52.3C44.7 53.3 43 53.2 42 52.1L25.5 35.5L31.5 29.5Z"
        fill="#10B981"
      />

      {/* Signature crimson cricket seam cutting across the K */}
      <path
        d="M12 40.5C21.5 35.5 35.5 28 52 17"
        stroke="#EF4444"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Micro seam stitches */}
      <path
        d="M23.5 31.8L25.5 35.2M31.5 27.6L33.5 31M39.5 23.2L41.4 26.5"
        stroke="#FEE2E2"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BrandLogo({ size = 'md', showHindi = true }) {
  const markSize = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark className={`${markSize} shrink-0`} />
      <span className="flex items-baseline gap-2">
        <span className="text-sm font-extrabold uppercase tracking-[0.14em] text-white">
          Krikbuzz
        </span>
        {showHindi && (
          <span className="font-sans text-xs font-bold tracking-normal text-red-400">
            क्रिकबज़
          </span>
        )}
      </span>
    </span>
  );
}
