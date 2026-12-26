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
                boundary: '#C27803',
                wicket: '#DC2626',
                telemetry: '#4CC3D1',
                crimson: '#AD1049',
                gold: '#C27803',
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
