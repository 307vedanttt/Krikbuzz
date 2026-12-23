'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_TOOL_SUMMARY = 8;
const MAX_LATEST_TURNS = 12;
const MAX_LATEST_CHARS = 14000;
const MAX_TURN_TEXT_CHARS = 4000;

function safeJsonParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function truncateText(text, maxChars) {
  if (!text || text.length <= maxChars) return text || '';
  return text.slice(0, maxChars).trimEnd() + '\n...[truncated]';
}

function summarizeToolInput(name, input) {
  if (!input || typeof input !== 'object') return name;
  const target =
    input.file_path ||
    input.path ||
    input.pattern ||
    input.command ||
    input.url ||
    input.query;
  if (typeof target === 'string' && target.trim()) {
    const clean = target.replace(/\s+/g, ' ').trim();
    const short = clean.length > 90 ? clean.slice(0, 87) + '...' : clean;
    return `${name}(${short})`;
  }
  return name;
}

function stripSystemReminders(text) {
  if (!text) return '';
  return text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, '').trim();
}

function extractBlocks(content) {
  if (typeof content === 'string') {
    return { text: stripSystemReminders(content), tools: [], hasOnlyToolResults: false };
  }
  if (!Array.isArray(content)) {
    return { text: '', tools: [], hasOnlyToolResults: false };
  }

  const textParts = [];
  const tools = [];
  let toolResultCount = 0;

  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') {
      const cleaned = stripSystemReminders(block.text);
      if (cleaned) textParts.push(cleaned);
    } else if (block.type === 'tool_use' && block.name) {
      tools.push(summarizeToolInput(block.name, block.input));
    } else if (block.type === 'tool_result') {
      toolResultCount += 1;
    }
  }

  const hasOnlyToolResults =
    textParts.length === 0 && tools.length === 0 && toolResultCount > 0;

  return {
    text: textParts.join('\n\n').trim(),
    tools,
    hasOnlyToolResults,
  };
}

function parseTranscript(transcriptPath) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    return [];
  }

  const raw = fs.readFileSync(transcriptPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const turns = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const record = safeJsonParse(trimmed);
    if (!record || record.isMeta) continue;

    const msg = record.message && typeof record.message === 'object' ? record.message : record;
    const role = msg.role || (record.type === 'user' || record.type === 'assistant' ? record.type : null);
    if (role !== 'user' && role !== 'assistant') continue;

    const { text, tools, hasOnlyToolResults } = extractBlocks(msg.content);
    if (hasOnlyToolResults) continue;
    if (!text && tools.length === 0) continue;

    const timestamp = record.timestamp || new Date().toISOString();

    const prev = turns[turns.length - 1];
    if (role === 'assistant' && prev && prev.role === 'assistant') {
      if (text) {
        prev.text = prev.text ? `${prev.text}\n\n${text}` : text;
      }
      for (const t of tools) {
        if (!prev.tools.includes(t)) prev.tools.push(t);
      }
      prev.timestamp = timestamp;
      continue;
    }

    turns.push({
      index: turns.length,
      role,
      timestamp,
      text,
      tools,
    });
  }

  return turns;
}

function formatTurnMarkdown(turn, maxChars) {
  const label = turn.role === 'user' ? 'User' : 'Claude';
  const header = `### [${turn.index + 1}] ${label} (${turn.timestamp})`;
  const parts = [header];

  if (turn.text) {
    parts.push(maxChars ? truncateText(turn.text, maxChars) : turn.text);
  }
  if (turn.tools && turn.tools.length > 0) {
    const shown = turn.tools.slice(0, MAX_TOOL_SUMMARY);
    const extra = turn.tools.length > MAX_TOOL_SUMMARY ? ` (+${turn.tools.length - MAX_TOOL_SUMMARY} more)` : '';
    parts.push(`_Tools used:_ \`${shown.join('`, `')}\`${extra}`);
  }
  return parts.join('\n\n');
}

function sanitizeFilename(id) {
  return String(id || 'default').replace(/[^a-zA-Z0-9._-]/g, '_');
}

function syncSessionTurns({ projectDir, sessionId, hookEvent, turns, setAsLatest = true }) {
  if (!Array.isArray(turns) || turns.length === 0) return null;

  const syncDir = path.join(projectDir, '.claude-sync');
  const sessionsDir = path.join(syncDir, 'sessions');
  fs.mkdirSync(sessionsDir, { recursive: true });

  const safeSession = sanitizeFilename(sessionId);
  const sessionFileRel = `.claude-sync/sessions/${safeSession}.md`;
  const sessionFileAbs = path.join(sessionsDir, `${safeSession}.md`);

  const sessionHeader = [
    `# Claude Code Session: ${sessionId}`,
    '',
    `- **Project**: \`${projectDir}\``,
    `- **Last synced**: ${new Date().toISOString()} (${hookEvent})`,
    `- **Total turns**: ${turns.length}`,
    '',
    '---',
    '',
  ].join('\n');

  const fullSessionBody = turns.map((t) => formatTurnMarkdown(t, 0)).join('\n\n---\n\n');
  fs.writeFileSync(sessionFileAbs, sessionHeader + fullSessionBody + '\n', 'utf8');

  if (!setAsLatest) {
    return { sessionId, turnCount: turns.length, sessionFile: sessionFileRel };
  }

  const recentTurns = turns.slice(-MAX_LATEST_TURNS);
  let latestBlocks = recentTurns.map((t) => formatTurnMarkdown(t, MAX_TURN_TEXT_CHARS));
  while (latestBlocks.length > 1 && latestBlocks.join('\n\n---\n\n').length > MAX_LATEST_CHARS) {
    latestBlocks.shift();
  }

  const latestHeader = [
    '# Latest Claude Code Conversation Context',
    '',
    `- **Active session**: \`${sessionId}\``,
    `- **Updated**: ${new Date().toISOString()} (${hookEvent})`,
    `- **Full transcript**: \`${sessionFileRel}\``,
    '',
    '---',
    '',
  ].join('\n');

  fs.writeFileSync(
    path.join(syncDir, 'latest.md'),
    latestHeader + latestBlocks.join('\n\n---\n\n') + '\n',
    'utf8'
  );

  const compactTurns = turns.map((t) => ({
    index: t.index,
    role: t.role,
    timestamp: t.timestamp,
    text: truncateText(t.text, MAX_TURN_TEXT_CHARS),
    tools: t.tools.slice(0, MAX_TOOL_SUMMARY),
  }));

  fs.writeFileSync(path.join(syncDir, 'turns.json'), JSON.stringify(compactTurns, null, 2), 'utf8');

  const contentHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(compactTurns))
    .digest('hex');

  const state = {
    sessionId,
    updatedAt: new Date().toISOString(),
    hookEvent,
    turnCount: compactTurns.length,
    contentHash,
    latestFile: '.claude-sync/latest.md',
    sessionFile: sessionFileRel,
    turnsFile: '.claude-sync/turns.json',
  };

  fs.writeFileSync(path.join(syncDir, 'state.json'), JSON.stringify(state, null, 2), 'utf8');
  return state;
}

module.exports = {
  safeJsonParse,
  parseTranscript,
  syncSessionTurns,
};
