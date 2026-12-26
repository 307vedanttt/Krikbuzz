import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MAX_BACKUPS = 10;
const dbPath = path.resolve(process.cwd(), process.env.DB_PATH || './data/krikbuzz.db');
const backupDir = path.join(path.dirname(dbPath), 'backups');

if (!fs.existsSync(dbPath)) {
  console.error(`Database file not found at ${dbPath}`);
  process.exit(1);
}

fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const destPath = path.join(backupDir, `krikbuzz-${stamp}.db`);

// Use VACUUM INTO for a consistent snapshot even while WAL is active.
const db = new DatabaseSync(dbPath);
try {
  const escapedDest = destPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escapedDest}'`);
} finally {
  db.close();
}

const backups = fs
  .readdirSync(backupDir)
  .filter((name) => name.startsWith('krikbuzz-') && name.endsWith('.db'))
  .sort()
  .reverse();

for (const oldFile of backups.slice(MAX_BACKUPS)) {
  fs.rmSync(path.join(backupDir, oldFile), { force: true });
}

const sizeBytes = fs.statSync(destPath).size;
console.log(
  JSON.stringify({
    status: 'ok',
    backup: destPath,
    sizeBytes,
    retained: Math.min(backups.length, MAX_BACKUPS),
  })
);
