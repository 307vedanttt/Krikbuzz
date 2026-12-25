import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
const DEFAULT_SECRET = 'krikbuzz-dev-secret-change-me';
export function getJwtSecret() {
    return process.env.JWT_SECRET || DEFAULT_SECRET;
}
export function hashPassword(password) {
    return bcrypt.hashSync(password, 10);
}
export function verifyPassword(password, hash) {
    return bcrypt.compareSync(password, hash);
}
export function signToken(user) {
    return jwt.sign({ sub: user.id, email: user.email, name: user.name, role: user.role }, getJwtSecret(), { expiresIn: '7d' });
}
export function verifyToken(token) {
    try {
        const decoded = jwt.verify(token, getJwtSecret());
        if (typeof decoded.sub !== 'number' ||
            typeof decoded.email !== 'string' ||
            typeof decoded.name !== 'string' ||
            (decoded.role !== 'fan' && decoded.role !== 'admin')) {
            return null;
        }
        return {
            id: decoded.sub,
            email: decoded.email,
            name: decoded.name,
            role: decoded.role,
        };
    }
    catch {
        return null;
    }
}
export function requireAuth(req, res, next) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing or invalid Bearer token' });
        return;
    }
    const token = header.slice('Bearer '.length).trim();
    const user = verifyToken(token);
    if (!user) {
        res.status(401).json({ error: 'Invalid or expired token' });
        return;
    }
    req.user = user;
    next();
}
export function requireAdmin(req, res, next) {
    if (!req.user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
    }
    if (req.user.role !== 'admin') {
        res.status(403).json({ error: 'Admin role required' });
        return;
    }
    next();
}
