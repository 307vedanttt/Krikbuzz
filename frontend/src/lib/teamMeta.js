const TEAM_PALETTES = [
  { match: /india/i, code: 'IND', cls: 'border-sky-400/55 bg-sky-500/20 text-sky-100', hex: '#0284C7' },
  { match: /australia/i, code: 'AUS', cls: 'border-amber-400/55 bg-amber-500/20 text-amber-100', hex: '#D97706' },
  { match: /new zealand/i, code: 'NZ', cls: 'border-slate-300/45 bg-slate-500/25 text-white', hex: '#475569' },
  { match: /england/i, code: 'ENG', cls: 'border-rose-400/55 bg-rose-500/20 text-rose-100', hex: '#E11D48' },
  { match: /south africa/i, code: 'SA', cls: 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100', hex: '#059669' },
  { match: /pakistan/i, code: 'PAK', cls: 'border-green-400/55 bg-green-500/20 text-green-100', hex: '#16A34A' },
  { match: /sri lanka/i, code: 'SL', cls: 'border-blue-400/55 bg-blue-500/20 text-blue-100', hex: '#1D4ED8' },
  { match: /west indies/i, code: 'WI', cls: 'border-red-400/55 bg-red-800/40 text-red-100', hex: '#991B1B' },
  { match: /afghanistan/i, code: 'AFG', cls: 'border-indigo-400/55 bg-indigo-500/20 text-indigo-100', hex: '#4F46E5' },
  { match: /bangladesh/i, code: 'BAN', cls: 'border-teal-400/55 bg-teal-500/20 text-teal-100', hex: '#0D9488' },
  { match: /nepal/i, code: 'NEP', cls: 'border-red-400/55 bg-red-500/20 text-red-100', hex: '#DC2626' },
  { match: /kuwait/i, code: 'KUW', cls: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100', hex: '#10B981' },
  { match: /canada/i, code: 'CAN', cls: 'border-red-400/55 bg-red-500/20 text-red-100', hex: '#EF4444' },
  { match: /uganda/i, code: 'UGA', cls: 'border-yellow-400/55 bg-yellow-500/20 text-yellow-100', hex: '#CA8A04' },
  { match: /bahrain/i, code: 'BHR', cls: 'border-red-400/50 bg-red-500/20 text-red-100', hex: '#DC2626' },
  { match: /bhutan/i, code: 'BHU', cls: 'border-orange-400/55 bg-orange-500/20 text-orange-100', hex: '#EA580C' },
  { match: /chennai/i, code: 'CSK', cls: 'border-yellow-400/60 bg-yellow-500/20 text-yellow-100', hex: '#EAB308' },
  { match: /mumbai/i, code: 'MI', cls: 'border-sky-400/60 bg-sky-500/20 text-sky-100', hex: '#0284C7' },
  { match: /royal challengers|bengaluru|bangalore/i, code: 'RCB', cls: 'border-red-400/55 bg-red-500/25 text-red-100', hex: '#DC2626' },
  { match: /kolkata/i, code: 'KKR', cls: 'border-violet-400/55 bg-violet-500/25 text-violet-100', hex: '#7C3AED' },
  { match: /melbourne stars/i, code: 'MS', cls: 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100', hex: '#059669' },
  { match: /melbourne renegades/i, code: 'MR', cls: 'border-red-400/55 bg-red-500/20 text-red-100', hex: '#DC2626' },
  { match: /brisbane heat/i, code: 'BH', cls: 'border-cyan-400/55 bg-cyan-500/20 text-cyan-100', hex: '#0891B2' },
  { match: /sydney sixers/i, code: 'SS', cls: 'border-pink-400/55 bg-pink-500/20 text-pink-100', hex: '#DB2777' },
  { match: /sydney thunder/i, code: 'ST', cls: 'border-lime-400/55 bg-lime-500/20 text-lime-100', hex: '#65A30D' },
  { match: /perth scorchers/i, code: 'PS', cls: 'border-orange-400/55 bg-orange-500/20 text-orange-100', hex: '#EA580C' },
  { match: /adelaide strikers/i, code: 'AS', cls: 'border-sky-400/55 bg-sky-500/20 text-sky-100', hex: '#0284C7' },
  { match: /hobart hurricanes/i, code: 'HH', cls: 'border-purple-400/55 bg-purple-500/20 text-purple-100', hex: '#9333EA' },
  { match: /abu dhabi knight riders/i, code: 'ADKR', cls: 'border-violet-400/50 bg-violet-500/20 text-violet-100', hex: '#6D28D9' },
];

const FALLBACK_TINTS = [
  { cls: 'border-sky-400/40 bg-sky-500/15 text-sky-100', hex: '#0369A1' },
  { cls: 'border-amber-400/40 bg-amber-500/15 text-amber-100', hex: '#B45309' },
  { cls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100', hex: '#047857' },
  { cls: 'border-violet-400/40 bg-violet-500/15 text-violet-100', hex: '#6D28D9' },
  { cls: 'border-rose-400/40 bg-rose-500/15 text-rose-100', hex: '#BE123C' },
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
    return { code: hit.code, cls: hit.cls, hex: hit.hex };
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
  const fallback = FALLBACK_TINTS[hashString(clean) % FALLBACK_TINTS.length];
  return { code, cls: fallback.cls, hex: fallback.hex };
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
