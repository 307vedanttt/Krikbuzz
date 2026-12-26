const config = {
    content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
    theme: {
        extend: {
            colors: {
                void: '#060C0A',
                obsidian: '#09110E',
                stadium: '#101B16',
                carbon: '#16251F',
                floodlight: '#10B981',
                boundary: '#D97706',
                wicket: '#DC2626',
                telemetry: '#38BDF8',
                crimson: '#DC2626',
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
