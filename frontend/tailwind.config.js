const config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        void: '#0E1217',
        obsidian: '#14191F',
        stadium: '#1A1F27',
        carbon: '#232933',
        floodlight: '#AD1049',
        boundary: '#B45309',
        wicket: '#DC2626',
        telemetry: '#4CC3D1',
        crimson: '#AD1049',
        gold: '#B45309',
      },
      fontFamily: {
        display: ['Sofia Sans Extra Condensed', 'Barlow Condensed', 'system-ui', 'sans-serif'],
        sans: ['Sofia Sans', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        card: '2px',
        bento: '2px',
        tile: '2px',
      },
      transitionTimingFunction: {
        expo: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
