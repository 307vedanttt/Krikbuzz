const config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Core broadcast neutrals (used cleanly across Home & Match Centre)
        void: '#070E1A',
        obsidian: '#0B172A',
        stadium: '#122038',
        carbon: '#1B2D4B',
        paper: '#F7F8FA',
        rule: '#E2E7F0',
        // Purpose-assigned cricket accents (never decorative spam)
        brand: '#1E40AF',
        'brand-bright': '#2563EB',
        floodlight: '#10B981',
        boundary: '#D97706',
        wicket: '#DC2626',
        telemetry: '#0284C7',
        crimson: '#DC2626',
        gold: '#D97706',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Barlow Condensed', 'system-ui', 'sans-serif'],
        sans: ['var(--font-sans)', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        card: '12px',
        bento: '16px',
        tile: '12px',
      },
      transitionTimingFunction: {
        expo: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
