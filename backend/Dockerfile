FROM node:24-slim

WORKDIR /app

# Install production dependencies only
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application source and scripts
COPY src ./src
COPY scripts ./scripts

# Ensure data directory exists for SQLite
RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=4000
ENV DB_PATH=/app/data/krikbuzz.db
ENV DEMO_BALL_INTERVAL_MS=2500

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
