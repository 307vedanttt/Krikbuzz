const TEAM_PALETTES = [
  { match: /india/i, code: 'IND', cls: 'border-sky-400/40 bg-sky-500/15 text-sky-200' },
  { match: /australia/i, code: 'AUS', cls: 'border-amber-400/45 bg-amber-500/15 text-amber-200' },
  { match: /new zealand/i, code: 'NZ', cls: 'border-zinc-300/35 bg-zinc-400/15 text-zinc-100' },
  { match: /england/i, code: 'ENG', cls: 'border-rose-400/40 bg-rose-500/15 text-rose-200' },
  { match: /south africa/i, code: 'SA', cls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' },
  { match: /pakistan/i, code: 'PAK', cls: 'border-green-400/40 bg-green-500/15 text-green-200' },
  { match: /sri lanka/i, code: 'SL', cls: 'border-blue-400/40 bg-blue-500/15 text-blue-200' },
  { match: /west indies/i, code: 'WI', cls: 'border-red-400/40 bg-red-900/35 text-red-200' },
  { match: /afghanistan/i, code: 'AFG', cls: 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200' },
  { match: /bangladesh/i, code: 'BAN', cls: 'border-teal-400/40 bg-teal-500/15 text-teal-200' },
  { match: /nepal/i, code: 'NEP', cls: 'border-red-400/40 bg-red-500/15 text-red-200' },
  { match: /kuwait/i, code: 'KUW', cls: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200' },
  { match: /canada/i, code: 'CAN', cls: 'border-red-400/40 bg-red-500/15 text-red-200' },
  { match: /uganda/i, code: 'UGA', cls: 'border-yellow-400/40 bg-yellow-500/15 text-yellow-200' },
  { match: /bahrain/i, code: 'BHR', cls: 'border-red-400/35 bg-red-500/15 text-red-200' },
  { match: /bhutan/i, code: 'BHU', cls: 'border-orange-400/40 bg-orange-500/15 text-orange-200' },
  { match: /chennai/i, code: 'CSK', cls: 'border-yellow-400/50 bg-yellow-500/15 text-yellow-200' },
  { match: /mumbai/i, code: 'MI', cls: 'border-sky-400/50 bg-sky-500/15 text-sky-200' },
  { match: /royal challengers|bengaluru|bangalore/i, code: 'RCB', cls: 'border-red-400/45 bg-red-500/15 text-red-200' },
  { match: /kolkata/i, code: 'KKR', cls: 'border-violet-400/45 bg-violet-500/15 text-violet-200' },
  { match: /melbourne stars/i, code: 'MS', cls: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200' },
  { match: /melbourne renegades/i, code: 'MR', cls: 'border-red-400/45 bg-red-500/15 text-red-200' },
  { match: /brisbane heat/i, code: 'BH', cls: 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200' },
  { match: /sydney sixers/i, code: 'SS', cls: 'border-pink-400/45 bg-pink-500/15 text-pink-200' },
  { match: /sydney thunder/i, code: 'ST', cls: 'border-lime-400/45 bg-lime-500/15 text-lime-200' },
  { match: /perth scorchers/i, code: 'PS', cls: 'border-orange-400/45 bg-orange-500/15 text-orange-200' },
  { match: /adelaide strikers/i, code: 'AS', cls: 'border-sky-400/45 bg-sky-500/15 text-sky-200' },
  { match: /hobart hurricanes/i, code: 'HH', cls: 'border-purple-400/45 bg-purple-500/15 text-purple-200' },
  { match: /abu dhabi knight riders/i, code: 'ADKR', cls: 'border-violet-400/40 bg-violet-500/15 text-violet-200' },
];

const FALLBACK_TINTS = [
  'border-sky-400/30 bg-sky-500/10 text-sky-200',
  'border-amber-400/30 bg-amber-500/10 text-amber-200',
  'border-emerald-400/30 bg-emerald-500/10 text-emerald-200',
  'border-violet-400/30 bg-violet-500/10 text-violet-200',
  'border-rose-400/30 bg-rose-500/10 text-rose-200',
];

function hashString(str = '') {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getTeamStyle(name = '') {
  const clean = name.trim();
  const hit = TEAM_PALETTES.find((t) => t.match.test(clean));
  if (hit) {
    return { code: hit.code, cls: hit.cls };
  }
  const words = clean.split(/\s+/).filter(Boolean);
  const code =
    words.length === 0
      ? 'TM'
      : words.length === 1
      ? words[0].slice(0, 3).toUpperCase()
      : words
          .slice(0, 2)
          .map((w) => w[0])
          .join('')
          .toUpperCase();
  const cls = FALLBACK_TINTS[hashString(clean) % FALLBACK_TINTS.length];
  return { code, cls };
}

export function formatVenue(venue = '') {
  if (!venue) return '';
  const parts = venue
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set();
  const deduped = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(part);
    }
  }
  return deduped.join(', ');
}

export function getPlayerInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
