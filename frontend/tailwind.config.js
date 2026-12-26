const config = {
    content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
    theme: {
        extend: {
            colors: {
                void: '#050F0B',
                obsidian: '#07140F',
                stadium: '#0C1F17',
                carbon: '#132D22',
                floodlight: '#10B981',
                boundary: '#D97706',
                wicket: '#C81E2E',
                telemetry: '#38BDF8',
                crimson: '#C81E2E',
                gold: '#D97706',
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
