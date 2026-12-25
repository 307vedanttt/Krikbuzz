import { WebSocketServer, WebSocket } from 'ws';
import { Redis } from 'ioredis';
const REDIS_CHANNEL = 'krikbuzz:events';
export function createWsHub(server, getBallsSince, redisUrl) {
    const wss = new WebSocketServer({ server, path: '/ws' });
    const rooms = new Map();
    let pub = null;
    let sub = null;
    function deliverToRoom(event) {
        const targetRooms = event.matchId === 'world'
            ? Array.from(rooms.values())
            : rooms.get(event.matchId)
                ? [rooms.get(event.matchId)]
                : [];
        if (targetRooms.length === 0)
            return;
        const payload = JSON.stringify(event);
        for (const clients of targetRooms) {
            for (const client of clients) {
                if (client.ws.readyState !== WebSocket.OPEN)
                    continue;
                if (!client.ready) {
                    client.buffer.push(event);
                    continue;
                }
                if (event.type === 'ball' && typeof event.seq === 'number') {
                    if (event.seq <= client.lastSentSeq)
                        continue;
                    client.lastSentSeq = event.seq;
                }
                client.ws.send(payload);
            }
        }
    }
    if (redisUrl && redisUrl.trim()) {
        try {
            pub = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
            sub = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
            pub.on('error', () => { });
            sub.on('error', () => { });
            void sub.connect().then(() => sub?.subscribe(REDIS_CHANNEL)).catch(() => {
                pub = null;
                sub = null;
            });
            void pub.connect().catch(() => {
                pub = null;
            });
            sub.on('message', (_channel, raw) => {
                try {
                    const evt = JSON.parse(raw);
                    deliverToRoom(evt);
                }
                catch {
                    // Ignore malformed pubsub payload
                }
            });
        }
        catch {
            pub = null;
            sub = null;
        }
    }
    wss.on('connection', (ws, req) => {
        const reqUrl = new URL(req.url || '/ws', 'http://localhost');
        const matchId = reqUrl.searchParams.get('matchId') || 'demo';
        const rawSince = Number(reqUrl.searchParams.get('since') ?? '0');
        const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;
        const meta = {
            ws,
            matchId,
            lastSentSeq: since,
            ready: false,
            buffer: [],
        };
        let set = rooms.get(matchId);
        if (!set) {
            set = new Set();
            rooms.set(matchId, set);
        }
        set.add(meta);
        ws.on('close', () => {
            const room = rooms.get(matchId);
            if (room) {
                room.delete(meta);
                if (room.size === 0)
                    rooms.delete(matchId);
            }
        });
        ws.on('error', () => {
            ws.close();
        });
        // Catch-up replay: send every missed ball (seq > since) in strict order before live stream
        try {
            const missed = getBallsSince(matchId, since);
            for (const ball of missed) {
                if (ws.readyState !== WebSocket.OPEN)
                    break;
                if (ball.seq > meta.lastSentSeq) {
                    meta.lastSentSeq = ball.seq;
                    ws.send(JSON.stringify({ type: 'ball', ...ball }));
                }
            }
            // Flush any live events buffered during catch-up
            for (const evt of meta.buffer) {
                if (ws.readyState !== WebSocket.OPEN)
                    break;
                if (evt.type === 'ball' && typeof evt.seq === 'number') {
                    if (evt.seq <= meta.lastSentSeq)
                        continue;
                    meta.lastSentSeq = evt.seq;
                }
                ws.send(JSON.stringify(evt));
            }
            meta.buffer = [];
            meta.ready = true;
        }
        catch {
            meta.ready = true;
        }
    });
    return {
        broadcast(event) {
            if (pub && pub.status === 'ready') {
                void pub.publish(REDIS_CHANNEL, JSON.stringify(event)).catch(() => {
                    deliverToRoom(event);
                });
                return;
            }
            deliverToRoom(event);
        },
        getClientCount(matchId) {
            if (matchId)
                return rooms.get(matchId)?.size ?? 0;
            let total = 0;
            for (const s of rooms.values())
                total += s.size;
            return total;
        },
        async close() {
            for (const room of rooms.values()) {
                for (const client of room) {
                    client.ws.terminate();
                }
            }
            rooms.clear();
            await new Promise((resolve) => wss.close(() => resolve()));
            if (pub)
                await pub.quit().catch(() => { });
            if (sub)
                await sub.quit().catch(() => { });
        },
    };
}
