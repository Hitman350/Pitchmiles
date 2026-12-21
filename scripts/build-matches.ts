/**
 * Builds data/matches.json from the Cricsheet IPL zip (info block only), seasons 2022 onward.
 *
 * Run: npm run data:build
 * Input: .cache/cricsheet/ipl_male_json.zip (download from https://cricsheet.org/downloads/ipl_male_json.zip)
 *
 * The output is committed, so tests, CI and deploys never need the network.
 * Any venue or team string that isn't in the alias maps stops the script: a silent mismatch
 * would quietly produce wrong travel legs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';

const root = fileURLToPath(new URL('..', import.meta.url));
const ZIP_PATH = `${root}.cache/cricsheet/ipl_male_json.zip`;
const FIRST_SEASON = 2022;

type Slot = '15:30' | '19:30';
type ResultType = 'win' | 'tie' | 'no result' | 'abandoned';

export interface MatchRecord {
  id: string;
  season: number;
  date: string;
  slot: Slot;
  venue: string;
  teams: [string, string];
  homeTeam: string | null;
  stage: 'league' | 'playoff';
  matchNumber: number | null;
  playoffStage: string | null;
  winner: string | null;
  resultType: ResultType;
  source: 'cricsheet' | 'manual';
  cricsheetId: string | null;
}

interface CricsheetInfo {
  dates: string[];
  season: string | number;
  venue: string;
  teams: [string, string];
  event?: { match_number?: number; stage?: string };
  outcome?: { winner?: string; result?: string; eliminator?: string };
}

const readJson = (name: string) => JSON.parse(readFileSync(`${root}data/${name}`, 'utf8'));

function buildAliasMaps() {
  const venues: { id: string; aliases: string[] }[] = readJson('venues.json').venues;
  const venueByAlias = new Map<string, string>();
  for (const v of venues) for (const a of v.aliases) venueByAlias.set(a, v.id);

  const franchises: Record<string, { aliases: string[] }> = readJson('home-venues.json').franchises;
  const teamByAlias = new Map<string, string>();
  for (const [id, f] of Object.entries(franchises)) for (const a of f.aliases) teamByAlias.set(a, id);
  return { venueByAlias, teamByAlias };
}

function mapOrFail(map: Map<string, string>, key: string, what: string, file: string): string {
  const id = map.get(key);
  if (!id) throw new Error(`Unmapped ${what} "${key}" in ${file}. Add it to the aliases in data/.`);
  return id;
}

function resultOf(outcome: CricsheetInfo['outcome'], teamByAlias: Map<string, string>, file: string) {
  if (!outcome) throw new Error(`No outcome in ${file}`);
  if (outcome.winner)
    return { winner: mapOrFail(teamByAlias, outcome.winner, 'team', file), resultType: 'win' as const };
  if (outcome.result === 'tie') {
    // A tie is settled by a Super Over; Cricsheet records the Super Over winner as `eliminator`.
    const w = outcome.eliminator ? mapOrFail(teamByAlias, outcome.eliminator, 'team', file) : null;
    return { winner: w, resultType: 'tie' as const };
  }
  if (outcome.result === 'no result') return { winner: null, resultType: 'no result' as const };
  throw new Error(`Unknown outcome ${JSON.stringify(outcome)} in ${file}`);
}

/** The home team is the team whose home-venue list for that season contains the venue; otherwise neutral. */
function homeTeamOf(season: number, venue: string, teams: [string, string]): string | null {
  const seasonMap = readJson('home-venues.json').seasons[String(season)] as Record<string, string[] | string>;
  const homes = teams.filter(
    (t) => Array.isArray(seasonMap[t]) && (seasonMap[t] as string[]).includes(venue),
  );
  if (homes.length > 1) throw new Error(`Both teams are at home: ${season} ${venue} ${teams.join(' v ')}`);
  return homes[0] ?? null;
}

type Draft = Omit<MatchRecord, 'id' | 'slot' | 'homeTeam'>;

export function buildMatches(zipPath = ZIP_PATH): MatchRecord[] {
  const { venueByAlias, teamByAlias } = buildAliasMaps();
  const drafts: Draft[] = [];

  for (const entry of new AdmZip(zipPath).getEntries()) {
    if (!entry.entryName.endsWith('.json')) continue;
    const info: CricsheetInfo = JSON.parse(entry.getData().toString('utf8')).info;
    const date = info.dates[0];
    const season = Number(date.slice(0, 4));
    if (season < FIRST_SEASON) continue;

    const file = entry.entryName;
    const teams = info.teams.map((t) => mapOrFail(teamByAlias, t, 'team', file)) as [string, string];
    const stage = info.event?.match_number != null ? 'league' : 'playoff';
    if (stage === 'playoff' && !info.event?.stage)
      throw new Error(`Neither match number nor stage in ${file}`);

    drafts.push({
      season,
      date,
      venue: mapOrFail(venueByAlias, info.venue, 'venue', file),
      teams,
      stage,
      matchNumber: info.event?.match_number ?? null,
      playoffStage: stage === 'playoff' ? (info.event?.stage ?? null) : null,
      ...resultOf(info.outcome, teamByAlias, file),
      source: 'cricsheet',
      cricsheetId: file.replace('.json', ''),
    });
  }

  for (const f of readJson('missing-fixtures.json').fixtures) {
    drafts.push({
      season: f.season,
      date: f.date,
      venue: f.venue,
      teams: f.teams,
      stage: 'league',
      matchNumber: null,
      playoffStage: null,
      winner: null,
      resultType: 'abandoned',
      source: 'manual',
      cricsheetId: null,
    });
  }

  // Stable order: date, then match number (missing fixtures have none and go last on their date).
  drafts.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.matchNumber ?? 999) - (b.matchNumber ?? 999) ||
      a.teams.join().localeCompare(b.teams.join()),
  );

  // Slots: on a double-header date the first match is 15:30 and the second 19:30; a single match is 19:30.
  const perDate = new Map<string, number>();
  for (const d of drafts) perDate.set(d.date, (perDate.get(d.date) ?? 0) + 1);
  const seen = new Map<string, number>();
  const seasonCounter = new Map<number, number>();

  return drafts.map((d) => {
    const count = perDate.get(d.date) ?? 0;
    if (count > 2) throw new Error(`${count} matches on ${d.date}`);
    const index = seen.get(d.date) ?? 0;
    seen.set(d.date, index + 1);
    const n = (seasonCounter.get(d.season) ?? 0) + 1;
    seasonCounter.set(d.season, n);
    return {
      id: `${d.season}-${String(n).padStart(2, '0')}`,
      season: d.season,
      date: d.date,
      slot: count === 2 && index === 0 ? '15:30' : '19:30',
      venue: d.venue,
      teams: d.teams,
      homeTeam: d.season === 2022 ? null : homeTeamOf(d.season, d.venue, d.teams),
      stage: d.stage,
      matchNumber: d.matchNumber,
      playoffStage: d.playoffStage,
      winner: d.winner,
      resultType: d.resultType,
      source: d.source,
      cricsheetId: d.cricsheetId,
    };
  });
}

/** Every team plays 14 league matches, except the documented 2025 replay (PBKS and DC played 15). */
export function assertLeagueCounts(matches: MatchRecord[]) {
  const counts = new Map<string, number>();
  for (const m of matches) {
    if (m.stage !== 'league') continue;
    for (const t of m.teams) counts.set(`${m.season} ${t}`, (counts.get(`${m.season} ${t}`) ?? 0) + 1);
  }
  const problems: string[] = [];
  for (const [key, n] of counts) {
    const expected = key === '2025 PBKS' || key === '2025 DC' ? 15 : 14;
    if (n !== expected) problems.push(`${key}: ${n} league matches, expected ${expected}`);
  }
  if (problems.length) throw new Error(`League count check failed:\n${problems.join('\n')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const matches = buildMatches();
  assertLeagueCounts(matches);
  writeFileSync(`${root}data/matches.json`, `${JSON.stringify(matches, null, 1)}\n`);
  const bySeason = Object.groupBy(matches, (m) => String(m.season));
  for (const [s, ms] of Object.entries(bySeason)) {
    const league = ms?.filter((m) => m.stage === 'league') ?? [];
    const neutral = league.filter((m) => !m.homeTeam).length;
    console.log(
      `${s}: ${ms?.length} matches (${league.length} league, ${neutral} league without a home team)`,
    );
  }
}
