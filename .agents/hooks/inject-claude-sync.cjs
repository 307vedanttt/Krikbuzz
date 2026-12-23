'use strict';

const fs = require('fs');
const path = require('path');

const MAX_INJECT_CHARS = 12000;
const FALLBACK_RECENT_TURNS = 6;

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

function safeJsonRead(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function formatTurn(turn) {
  const speaker = turn.role === 'user' ? 'User' : 'Claude';
  const lines = [`[${turn.index + 1}] ${speaker} (${turn.timestamp}):`];
  if (turn.text) {
    lines.push(turn.text);
  }
  if (Array.isArray(turn.tools) && turn.tools.length > 0) {
    lines.push(`Tools: ${turn.tools.join(', ')}`);
  }
  return lines.join('\n');
}

function buildInjectedMessage(state, deltaTurns, isIncremental) {
  const header = [
    '[Claude Code Auto-Sync]',
    `New activity detected from Claude Code session "${state.sessionId}" (${state.updatedAt}).`,
    `Mode: ${isIncremental ? 'incremental turns since your last Antigravity turn' : 'recent session context'}.`,
    `Full archive: ${state.sessionFile}`,
    '',
  ].join('\n');

  const formatted = deltaTurns.map(formatTurn);
  while (formatted.length > 1 && (header + formatted.join('\n\n---\n\n')).length > MAX_INJECT_CHARS) {
    formatted.shift();
  }

  let body = formatted.join('\n\n---\n\n');
  const maxBody = MAX_INJECT_CHARS - header.length;
  if (body.length > maxBody && maxBody > 100) {
    body = body.slice(body.length - maxBody);
    body = '...[earlier portion trimmed]\n' + body;
  }

  return header + body;
}

async function main() {
  const rawStdin = await readStdin();
  let payload = {};
  try {
    payload = JSON.parse(rawStdin || '{}');
  } catch {
    process.stdout.write('{}');
    return;
  }

  // Only check once at the start of each user turn, not on tool-result follow-ups
  if (typeof payload.invocationNum === 'number' && payload.invocationNum !== 0) {
    process.stdout.write('{}');
    return;
  }

  const workspaceRoot = path.resolve(
    payload.cwd ||
      (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) ||
      path.resolve(__dirname, '..', '..')
  );

  const syncDir = path.join(workspaceRoot, '.claude-sync');
  const state = safeJsonRead(path.join(syncDir, 'state.json'));
  const turns = safeJsonRead(path.join(syncDir, 'turns.json'));

  if (!state || !Array.isArray(turns) || turns.length === 0) {
    process.stdout.write('{}');
    return;
  }

  const seenPath = payload.artifactDirectoryPath
    ? path.join(payload.artifactDirectoryPath, 'scratch', '.claude_sync_seen.json')
    : path.join(syncDir, '.antigravity_seen.json');

  const seenAll = safeJsonRead(seenPath) || {};
  const convId = payload.conversationId || 'default';
  const prev = seenAll[convId];

  if (
    prev &&
    prev.sessionId === state.sessionId &&
    prev.contentHash === state.contentHash
  ) {
    process.stdout.write('{}');
    return;
  }

  let deltaTurns;
  let isIncremental = false;

  if (
    prev &&
    prev.sessionId === state.sessionId &&
    typeof prev.turnCount === 'number' &&
    prev.turnCount > 0 &&
    prev.turnCount < turns.length
  ) {
    deltaTurns = turns.slice(prev.turnCount);
    isIncremental = true;
  } else {
    deltaTurns = turns.slice(-FALLBACK_RECENT_TURNS);
  }

  const systemMessage = buildInjectedMessage(state, deltaTurns, isIncremental);

  seenAll[convId] = {
    sessionId: state.sessionId,
    turnCount: turns.length,
    contentHash: state.contentHash,
    syncedAt: new Date().toISOString(),
  };

  fs.mkdirSync(path.dirname(seenPath), { recursive: true });
  fs.writeFileSync(seenPath, JSON.stringify(seenAll, null, 2), 'utf8');

  const output = {
    injectSteps: [
      {
        systemMessage: {
          systemMessage,
        },
      },
    ],
    terminationBehavior: '',
  };

  process.stdout.write(JSON.stringify(output));
}

main().catch(() => {
  process.stdout.write('{}');
});
