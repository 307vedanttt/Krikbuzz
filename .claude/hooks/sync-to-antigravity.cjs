'use strict';

const fs = require('fs');
const path = require('path');
const { safeJsonParse, parseTranscript, syncSessionTurns } = require('./sync-lib.cjs');

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(data));
  });
}

async function main() {
  const rawStdin = await readStdin();
  const payload = safeJsonParse(rawStdin) || {};

  const projectDir = path.resolve(
    process.env.CLAUDE_PROJECT_DIR || payload.cwd || path.resolve(__dirname, '..', '..')
  );

  const sessionId = payload.session_id || 'unknown-session';
  const hookEvent = payload.hook_event_name || 'unknown';
  const turns = parseTranscript(payload.transcript_path || '');

  if (typeof payload.prompt === 'string' && payload.prompt.trim()) {
    const cleanPrompt = payload.prompt.trim();
    const last = turns[turns.length - 1];
    if (!last || last.role !== 'user' || last.text !== cleanPrompt) {
      turns.push({
        index: turns.length,
        role: 'user',
        timestamp: new Date().toISOString(),
        text: cleanPrompt,
        tools: [],
      });
    }
  }

  syncSessionTurns({ projectDir, sessionId, hookEvent, turns, setAsLatest: true });
}

main().catch((err) => {
  try {
    const projectDir = path.resolve(
      process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '..', '..')
    );
    const syncDir = path.join(projectDir, '.claude-sync');
    fs.mkdirSync(syncDir, { recursive: true });
    fs.appendFileSync(
      path.join(syncDir, 'sync-error.log'),
      `[${new Date().toISOString()}] ${err && err.stack ? err.stack : String(err)}\n`,
      'utf8'
    );
  } catch {
    // Never fail Claude Code hook execution
  }
});
