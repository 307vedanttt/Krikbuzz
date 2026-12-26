const config = {
    content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
    theme: {
        extend: {
            colors: {
                void: '#040711',
                obsidian: '#060A16',
                stadium: '#0D1429',
                carbon: '#131D3A',
                floodlight: '#10B981',
                boundary: '#F59E0B',
                wicket: '#E11D48',
                telemetry: '#38BDF8',
                crimson: '#E11D48',
                gold: '#FBBF24',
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
