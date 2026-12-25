'use client';

interface AudioEqualizerProps {
  active: boolean;
  bars?: number;
  className?: string;
}

const HEIGHT_PROFILE = [0.45, 0.9, 0.65, 1, 0.55, 0.85, 0.7, 0.95, 0.5, 0.8, 0.6, 0.92, 0.48, 0.76, 0.88, 0.58];

export function AudioEqualizer({ active, bars = 12, className = '' }: AudioEqualizerProps) {
  return (
    <div
      aria-hidden="true"
      className={`flex h-4 items-end gap-[2px] ${className}`}
    >
      {Array.from({ length: bars }, (_, idx) => {
        const scale = HEIGHT_PROFILE[idx % HEIGHT_PROFILE.length];
        return (
          <span
            key={idx}
            style={{
              height: `${Math.round(scale * 16)}px`,
              animationDelay: `${(idx % 6) * 90}ms`,
              animationDuration: `${680 + (idx % 4) * 140}ms`,
            }}
            className={`w-[2.5px] rounded-full transition-all duration-300 ${
              active
                ? 'eq-bar bg-gradient-to-t from-floodlight to-telemetry'
                : 'h-1 bg-white/25'
            }`}
          />
        );
      })}
    </div>
  );
}
