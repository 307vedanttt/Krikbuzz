'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseTranscript, syncSessionTurns } = require('./sync-lib.cjs');

const projectDir = path.resolve(__dirname, '..', '..');
const claudeProjectsDir = path.join(os.homedir(), '.claude', 'projects');

function findCandidateProjectDirs() {
  if (!fs.existsSync(claudeProjectsDir)) return [];
  const entries = fs.readdirSync(claudeProjectsDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && /acciojob/i.test(e.name))
    .map((e) => path.join(claudeProjectsDir, e.name));
}

function main() {
  const dirs = findCandidateProjectDirs();
  if (dirs.length === 0) {
    console.log(`No matching Claude project folders found under ${claudeProjectsDir}`);
    return;
  }

  const files = [];
  for (const dir of dirs) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        const fullPath = path.join(dir, entry.name);
        const stat = fs.statSync(fullPath);
        files.push({
          fullPath,
          sessionId: path.basename(entry.name, '.jsonl'),
          mtimeMs: stat.mtimeMs,
        });
      }
    }
  }

  if (files.length === 0) {
    console.log(`No .jsonl transcripts found in: ${dirs.join(', ')}`);
    return;
  }

  files.sort((a, b) => a.mtimeMs - b.mtimeMs);

  let imported = 0;
  let latestState = null;

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const turns = parseTranscript(file.fullPath);
    if (turns.length === 0) continue;

    const isLast = i === files.length - 1;
    const res = syncSessionTurns({
      projectDir,
      sessionId: file.sessionId,
      hookEvent: 'history-import',
      turns,
      setAsLatest: isLast,
    });
    if (res) {
      imported += 1;
      if (isLast) latestState = res;
    }
  }

  console.log(`Imported ${imported} Claude Code session(s) into .claude-sync/`);
  if (latestState) {
    console.log(`Latest session: ${latestState.sessionId} (${latestState.turnCount} turns)`);
  }
}

main();
