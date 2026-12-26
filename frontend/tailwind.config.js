const config = {
    content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
    theme: {
        extend: {
            colors: {
                void: '#0A0B0E',
                obsidian: '#0E0F12',
                stadium: '#15171C',
                carbon: '#1C1F26',
                floodlight: '#10B981',
                boundary: '#F59E0B',
                wicket: '#EF4444',
                telemetry: '#60A5FA',
            },
            fontFamily: {
                display: ['var(--font-display)', 'Barlow Condensed', 'system-ui', 'sans-serif'],
                sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'sans-serif'],
                mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
            },
            borderRadius: {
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
