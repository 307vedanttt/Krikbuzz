import 'dotenv/config';
import { createApp } from './app.js';
const port = Number(process.env.PORT || 4000);
const demoIntervalMs = Number(process.env.DEMO_BALL_INTERVAL_MS || 2500);
const ctx = createApp({
    startDemo: true,
    seedDemo: true,
    demoIntervalMs,
    startLiveFeeds: true,
});
ctx.server.listen(port, () => {
    console.log(`Krikbuzz Live API & WS listening on http://localhost:${port}`);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
        void ctx.shutdown().finally(() => process.exit(0));
    });
}
