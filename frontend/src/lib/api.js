export function getApiBaseUrl() {
    return (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
}
export function getWsBaseUrl() {
    const explicit = process.env.NEXT_PUBLIC_WS_URL;
    if (explicit)
        return explicit.replace(/\/+$/, '');
    const api = getApiBaseUrl();
    return api.replace(/^http/i, 'ws') + '/ws';
}
export class ApiError extends Error {
    status;
    payload;
    constructor(message, status, payload) {
        super(message);
        this.status = status;
        this.payload = payload;
    }
}
export async function apiRequest(path, options = {}) {
    const headers = {
        'Content-Type': 'application/json',
    };
    if (options.token) {
        headers.Authorization = `Bearer ${options.token}`;
    }
    const res = await fetch(`${getApiBaseUrl()}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = (await res.json().catch(() => ({})));
    if (!res.ok) {
        const message = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
        throw new ApiError(message, res.status, data);
    }
    return data;
}
const OFFLINE_CACHE_KEY = 'krikbuzz_offline_cache_v1';
export function saveOfflineCache(matchId, match, balls, scorecard) {
    if (typeof window === 'undefined')
        return;
    try {
        localStorage.setItem(`${OFFLINE_CACHE_KEY}:${matchId}`, JSON.stringify({
            match,
            balls: balls.slice(-60),
            scorecard: scorecard ?? null,
            cachedAt: new Date().toISOString(),
        }));
    }
    catch {
        // Ignore storage quota errors
    }
}
export function loadOfflineCache(matchId) {
    if (typeof window === 'undefined')
        return null;
    try {
        const raw = localStorage.getItem(`${OFFLINE_CACHE_KEY}:${matchId}`);
        return raw ? JSON.parse(raw) : null;
    }
    catch {
        return null;
    }
}
