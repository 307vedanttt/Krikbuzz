import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import AdmZip from 'adm-zip';

export interface PlayerMatchEntry {
  matchId: string;
  title: string;
  eventName: string;
  venue: string;
  date: string;
  format: string;
  team: string;
  batting: {
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    strikeRate: string;
    dismissal: string;
    notOut: boolean;
  } | null;
  bowling: {
    overs: string;
    wickets: number;
    runsConceded: number;
    economy: string;
  } | null;
}

export interface PlayerSearchHit {
  name: string;
  teams: string[];
  matches: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
  highScore: string;
  wickets: number;
  economy: string;
  oversBowled: string;
}

export interface PlayerLeadersDto {
  totalIndexed: number;
  topRunScorers: PlayerSearchHit[];
  topWicketTakers: PlayerSearchHit[];
  topSixHitters: PlayerSearchHit[];
}

export interface PlayerProfileDto {
  name: string;
  teams: string[];
  source: string;
  country: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  careerStats: Array<{ fn: string; matchtype: string; stat: string; value: string }>;
  summary: {
    matches: number;
    innings: number;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    highestScore: string;
    average: string;
    strikeRate: string;
    notOuts: number;
    wickets: number;
    runsConceded: number;
    oversBowled: string;
    economy: string;
    bestBowling: string;
  };
  recentMatches: PlayerMatchEntry[];
}

interface CricsheetDelivery {
  batter: string;
  bowler: string;
  non_striker: string;
  runs: { batter: number; extras: number; total: number };
  extras?: Record<string, number>;
  wickets?: Array<{ player_out: string; kind: string; fielders?: Array<{ name?: string }> }>;
}

interface CricsheetMatch {
  info: {
    teams?: [string, string];
    venue?: string;
    city?: string;
    dates?: string[];
    match_type?: string;
    event?: { name?: string };
    players?: Record<string, string[]>;
  };
  innings?: Array<{
    team: string;
    overs: Array<{ over: number; deliveries: CricsheetDelivery[] }>;
  }>;
}

interface MutablePlayerAgg {
  displayName: string;
  teams: Set<string>;
  matches: Map<string, PlayerMatchEntry>;
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

function extractSurname(name: string): string {
  const parts = normalizeName(name).split(' ').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function firstInitial(name: string): string {
  const parts = normalizeName(name).split(' ').filter(Boolean);
  return parts[0]?.[0] || '';
}

function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export class PlayerStatsIndex {
  private players = new Map<string, MutablePlayerAgg>();
  private indexedZipMtime = 0;

  indexFromCricsheetZip(cacheDir = path.resolve('./data/cricsheet')): number {
    const zipPath = path.join(cacheDir, 'recently_played_7_json.zip');
    if (!fs.existsSync(zipPath)) return this.players.size;

    const mtime = fs.statSync(zipPath).mtimeMs;
    if (mtime === this.indexedZipMtime && this.players.size > 0) {
      return this.players.size;
    }

    const zip = new AdmZip(fs.readFileSync(zipPath));
    this.players.clear();

    for (const entry of zip.getEntries()) {
      if (!entry.entryName.endsWith('.json')) continue;
      try {
        const data = JSON.parse(entry.getData().toString('utf8')) as CricsheetMatch;
        if (!data?.info?.teams || !Array.isArray(data.innings)) continue;

        const fileId = path.basename(entry.entryName, '.json');
        const matchId = `cricsheet-${fileId}`;
        const title = `${data.info.teams[0]} vs ${data.info.teams[1]}`;
        const eventName = data.info.event?.name || data.info.match_type || 'Official Match';
        const venue = [data.info.venue, data.info.city].filter(Boolean).join(', ') || 'Official Venue';
        const date = data.info.dates?.[0] || '';
        const format = (data.info.match_type || 'T20').toUpperCase();

        // Register all listed XI players (even if they didn't bat/bowl)
        if (data.info.players) {
          for (const [team, list] of Object.entries(data.info.players)) {
            for (const pName of list) {
              this.ensureMatchEntry(pName, team, { matchId, title, eventName, venue, date, format });
            }
          }
        }

        for (const inn of data.innings) {
          const battingTeam = inn.team;
          const bowlingTeam =
            data.info.teams.find((t) => t !== battingTeam) || data.info.teams[1] || '';

          const batMap = new Map<
            string,
            { runs: number; balls: number; fours: number; sixes: number; dismissal: string; notOut: boolean }
          >();
          const bowlMap = new Map<
            string,
            { legalBalls: number; runsConceded: number; wickets: number }
          >();

          for (const ov of inn.overs || []) {
            for (const d of ov.deliveries || []) {
              const isWide = Boolean(d.extras?.wides);
              const isNoball = Boolean(d.extras?.noballs);
              const isBye = Boolean(d.extras?.byes || d.extras?.legbyes);
              const legalBall = !isWide && !isNoball;

              const bat = batMap.get(d.batter) || {
                runs: 0,
                balls: 0,
                fours: 0,
                sixes: 0,
                dismissal: 'not out',
                notOut: true,
              };
              bat.runs += d.runs.batter;
              if (d.runs.batter === 4) bat.fours += 1;
              if (d.runs.batter === 6) bat.sixes += 1;
              if (!isWide) bat.balls += 1;
              batMap.set(d.batter, bat);

              if (!batMap.has(d.non_striker)) {
                batMap.set(d.non_striker, {
                  runs: 0,
                  balls: 0,
                  fours: 0,
                  sixes: 0,
                  dismissal: 'not out',
                  notOut: true,
                });
              }

              const bowl = bowlMap.get(d.bowler) || {
                legalBalls: 0,
                runsConceded: 0,
                wickets: 0,
              };
              if (legalBall) bowl.legalBalls += 1;
              bowl.runsConceded += isBye ? 0 : d.runs.total;

              if (d.wickets && d.wickets.length > 0) {
                for (const w of d.wickets) {
                  if (w.kind !== 'run out') bowl.wickets += 1;
                  const outBat = batMap.get(w.player_out) || {
                    runs: 0,
                    balls: 0,
                    fours: 0,
                    sixes: 0,
                    dismissal: w.kind,
                    notOut: false,
                  };
                  const fielder = w.fielders?.[0]?.name;
                  outBat.notOut = false;
                  outBat.dismissal =
                    w.kind === 'bowled'
                      ? `b ${d.bowler}`
                      : w.kind === 'lbw'
                      ? `lbw b ${d.bowler}`
                      : fielder
                      ? `c ${fielder} b ${d.bowler}`
                      : `${w.kind} b ${d.bowler}`;
                  batMap.set(w.player_out, outBat);
                }
              }

              bowlMap.set(d.bowler, bowl);
            }
          }

          for (const [pName, b] of batMap.entries()) {
            const entryRef = this.ensureMatchEntry(pName, battingTeam, {
              matchId,
              title,
              eventName,
              venue,
              date,
              format,
            });
            entryRef.batting = {
              runs: b.runs,
              balls: b.balls,
              fours: b.fours,
              sixes: b.sixes,
              strikeRate: b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(1) : '0.0',
              dismissal: b.dismissal,
              notOut: b.notOut,
            };
          }

          for (const [pName, bw] of bowlMap.entries()) {
            const entryRef = this.ensureMatchEntry(pName, bowlingTeam, {
              matchId,
              title,
              eventName,
              venue,
              date,
              format,
            });
            entryRef.bowling = {
              overs: formatOvers(bw.legalBalls),
              wickets: bw.wickets,
              runsConceded: bw.runsConceded,
              economy:
                bw.legalBalls > 0 ? ((bw.runsConceded / bw.legalBalls) * 6).toFixed(2) : '0.00',
            };
          }
        }
      } catch {
        // Skip corrupt entry
      }
    }

    this.indexedZipMtime = mtime;
    return this.players.size;
  }

  private ensureMatchEntry(
    playerName: string,
    team: string,
    meta: {
      matchId: string;
      title: string;
      eventName: string;
      venue: string;
      date: string;
      format: string;
    }
  ): PlayerMatchEntry {
    const key = normalizeName(playerName);
    let agg = this.players.get(key);
    if (!agg) {
      agg = { displayName: playerName, teams: new Set(), matches: new Map() };
      this.players.set(key, agg);
    }
    if (team) agg.teams.add(team);

    let m = agg.matches.get(meta.matchId);
    if (!m) {
      m = {
        ...meta,
        team,
        batting: null,
        bowling: null,
      };
      agg.matches.set(meta.matchId, m);
    }
    return m;
  }

  getPlayerCount(): number {
    return this.players.size;
  }

  private summarizeAgg(agg: MutablePlayerAgg): PlayerSearchHit {
    let runs = 0;
    let balls = 0;
    let fours = 0;
    let sixes = 0;
    let highRuns = -1;
    let highNotOut = false;
    let wickets = 0;
    let runsConceded = 0;
    let legalBalls = 0;

    for (const m of agg.matches.values()) {
      if (m.batting) {
        runs += m.batting.runs;
        balls += m.batting.balls;
        fours += m.batting.fours;
        sixes += m.batting.sixes;
        if (
          m.batting.runs > highRuns ||
          (m.batting.runs === highRuns && m.batting.notOut && !highNotOut)
        ) {
          highRuns = m.batting.runs;
          highNotOut = m.batting.notOut;
        }
      }
      if (m.bowling) {
        wickets += m.bowling.wickets;
        runsConceded += m.bowling.runsConceded;
        const [o, b] = m.bowling.overs.split('.').map(Number);
        legalBalls += (o || 0) * 6 + (b || 0);
      }
    }

    return {
      name: agg.displayName,
      teams: Array.from(agg.teams),
      matches: agg.matches.size,
      runs,
      balls,
      fours,
      sixes,
      strikeRate: balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0',
      highScore: highRuns >= 0 ? `${highRuns}${highNotOut ? '*' : ''}` : '—',
      wickets,
      economy: legalBalls > 0 ? ((runsConceded / legalBalls) * 6).toFixed(2) : '0.00',
      oversBowled: formatOvers(legalBalls),
    };
  }

  searchPlayers(query: string, limit = 15): PlayerSearchHit[] {
    const q = normalizeName(query);
    const results: PlayerSearchHit[] = [];

    for (const agg of this.players.values()) {
      const norm = normalizeName(agg.displayName);
      if (q && !norm.includes(q)) continue;
      results.push(this.summarizeAgg(agg));
    }

    results.sort((a, b) => b.runs + b.wickets * 20 - (a.runs + a.wickets * 20));
    return results.slice(0, limit);
  }

  getStatLeaders(limit = 8): PlayerLeadersDto {
    const all = Array.from(this.players.values()).map((agg) => this.summarizeAgg(agg));

    const topRunScorers = [...all]
      .filter((p) => p.runs > 0)
      .sort((a, b) => b.runs - a.runs || Number(b.strikeRate) - Number(a.strikeRate))
      .slice(0, limit);

    const topWicketTakers = [...all]
      .filter((p) => p.wickets > 0)
      .sort((a, b) => b.wickets - a.wickets || Number(a.economy) - Number(b.economy))
      .slice(0, limit);

    const topSixHitters = [...all]
      .filter((p) => p.sixes > 0)
      .sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)
      .slice(0, limit);

    return {
      totalIndexed: this.players.size,
      topRunScorers,
      topWicketTakers,
      topSixHitters,
    };
  }

  private findAggregate(name: string): MutablePlayerAgg | null {
    const exact = this.players.get(normalizeName(name));
    if (exact) return exact;

    const targetSurname = extractSurname(name);
    const targetInitial = firstInitial(name);
    if (!targetSurname) return null;

    for (const agg of this.players.values()) {
      if (
        extractSurname(agg.displayName) === targetSurname &&
        firstInitial(agg.displayName) === targetInitial
      ) {
        return agg;
      }
    }
    return null;
  }

  async getPlayerProfile(db: DatabaseSync, rawName: string): Promise<PlayerProfileDto | null> {
    const agg = this.findAggregate(rawName);
    const displayName = agg?.displayName || rawName;
    const recentMatches = agg
      ? Array.from(agg.matches.values()).sort((a, b) => b.date.localeCompare(a.date))
      : [];

    let innings = 0;
    let notOuts = 0;
    let runs = 0;
    let balls = 0;
    let fours = 0;
    let sixes = 0;
    let highRuns = -1;
    let highNotOut = false;

    let wickets = 0;
    let runsConceded = 0;
    let legalBalls = 0;
    let bestWkts = -1;
    let bestRuns = 9999;

    for (const m of recentMatches) {
      if (m.batting) {
        innings += 1;
        if (m.batting.notOut) notOuts += 1;
        runs += m.batting.runs;
        balls += m.batting.balls;
        fours += m.batting.fours;
        sixes += m.batting.sixes;
        if (
          m.batting.runs > highRuns ||
          (m.batting.runs === highRuns && m.batting.notOut && !highNotOut)
        ) {
          highRuns = m.batting.runs;
          highNotOut = m.batting.notOut;
        }
      }
      if (m.bowling) {
        wickets += m.bowling.wickets;
        runsConceded += m.bowling.runsConceded;
        const [o, b] = m.bowling.overs.split('.').map(Number);
        legalBalls += (o || 0) * 6 + (b || 0);
        if (
          m.bowling.wickets > bestWkts ||
          (m.bowling.wickets === bestWkts && m.bowling.runsConceded < bestRuns)
        ) {
          bestWkts = m.bowling.wickets;
          bestRuns = m.bowling.runsConceded;
        }
      }
    }

    const dismissals = Math.max(0, innings - notOuts);
    const average =
      innings === 0 ? '—' : dismissals > 0 ? (runs / dismissals).toFixed(2) : `${runs}.00*`;
    const strikeRate = balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0';
    const economy = legalBalls > 0 ? ((runsConceded / legalBalls) * 6).toFixed(2) : '0.00';

    // Check SQLite cache or CricAPI career info if available
    const external = await fetchCricApiPlayerIfAvailable(db, displayName);

    if (!agg && !external) {
      return null;
    }

    const sources: string[] = [];
    if (agg) sources.push(`Cricsheet Official Matches (${recentMatches.length})`);
    if (external) sources.push('CricketData Career API');

    return {
      name: external?.displayName || displayName,
      teams: agg ? Array.from(agg.teams) : external?.country ? [external.country] : [],
      source: sources.join(' + '),
      country: external?.country || null,
      battingStyle: external?.battingStyle || null,
      bowlingStyle: external?.bowlingStyle || null,
      careerStats: external?.careerStats || [],
      summary: {
        matches: recentMatches.length,
        innings,
        runs,
        balls,
        fours,
        sixes,
        highestScore: highRuns >= 0 ? `${highRuns}${highNotOut ? '*' : ''}` : '—',
        average,
        strikeRate,
        notOuts,
        wickets,
        runsConceded,
        oversBowled: formatOvers(legalBalls),
        economy,
        bestBowling: bestWkts >= 0 ? `${bestWkts}/${bestRuns}` : '—',
      },
      recentMatches,
    };
  }
}

async function fetchCricApiPlayerIfAvailable(
  db: DatabaseSync,
  name: string
): Promise<{
  displayName: string;
  country: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  careerStats: Array<{ fn: string; matchtype: string; stat: string; value: string }>;
} | null> {
  const key = normalizeName(name);
  const cached = db
    .prepare('SELECT * FROM player_profiles WHERE name_key = ?')
    .get(key) as
    | {
        display_name: string;
        country: string | null;
        batting_style: string | null;
        bowling_style: string | null;
        career_stats_json: string | null;
      }
    | undefined;

  if (cached) {
    return {
      displayName: cached.display_name,
      country: cached.country,
      battingStyle: cached.batting_style,
      bowlingStyle: cached.bowling_style,
      careerStats: cached.career_stats_json
        ? (JSON.parse(cached.career_stats_json) as Array<{
            fn: string;
            matchtype: string;
            stat: string;
            value: string;
          }>)
        : [],
    };
  }

  const apiKey = (process.env.CRICAPI_KEY || '').trim();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const searchRes = await fetch(
      `https://api.cricapi.com/v1/players?apikey=${encodeURIComponent(apiKey)}&search=${encodeURIComponent(name)}`,
      { signal: controller.signal }
    );
    if (!searchRes.ok) return null;
    const searchJson = (await searchRes.json()) as {
      status?: string;
      data?: Array<{ id: string; name: string; country?: string }>;
    };
    if (searchJson.status !== 'success' || !searchJson.data?.length) return null;

    const first = searchJson.data[0];
    const infoRes = await fetch(
      `https://api.cricapi.com/v1/players_info?apikey=${encodeURIComponent(apiKey)}&id=${encodeURIComponent(first.id)}`,
      { signal: controller.signal }
    );
    if (!infoRes.ok) return null;
    const infoJson = (await infoRes.json()) as {
      status?: string;
      data?: {
        name?: string;
        country?: string;
        battingStyle?: string;
        bowlingStyle?: string;
        stats?: Array<{ fn: string; matchtype: string; stat: string; value: string }>;
      };
    };
    if (infoJson.status !== 'success' || !infoJson.data) return null;

    const profile = {
      displayName: infoJson.data.name || first.name,
      country: infoJson.data.country || first.country || null,
      battingStyle: infoJson.data.battingStyle || null,
      bowlingStyle: infoJson.data.bowlingStyle || null,
      careerStats: Array.isArray(infoJson.data.stats) ? infoJson.data.stats : [],
    };

    db.prepare(
      `INSERT OR REPLACE INTO player_profiles (
        name_key, display_name, country, batting_style, bowling_style, career_stats_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      key,
      profile.displayName,
      profile.country,
      profile.battingStyle,
      profile.bowlingStyle,
      JSON.stringify(profile.careerStats),
      Date.now()
    );

    return profile;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
