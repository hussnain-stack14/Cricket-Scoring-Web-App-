import { defaultQualification, playerTotals, rankPlayers } from './leaderboards.js';

export const rankingSnapshotCategories = {
  Batters: 'battingPerformance',
  Bowlers: 'bowlingPerformance',
  'All-Rounders': 'allRounderRating',
};

const VALID_CATEGORIES = new Set(Object.keys(rankingSnapshotCategories));
const UTC_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function utcSnapshotDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/** Normalizes a date string or Date instance to a UTC YYYY-MM-DD calendar date. */
export function normalizeSnapshotDate(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (UTC_DATE_RE.test(trimmed)) {
      const parsed = new Date(`${trimmed}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && utcSnapshotDate(parsed) === trimmed
        ? trimmed
        : null;
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : utcSnapshotDate(parsed);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return utcSnapshotDate(value);
  }
  return null;
}

function matchesScope(snapshot, teamId) {
  if (!snapshot || typeof snapshot !== 'object') return false;
  if (snapshot.scope !== undefined && snapshot.scope !== null && snapshot.scope !== 'team') {
    return false;
  }
  if (teamId !== undefined && teamId !== null && snapshot.teamId !== teamId) {
    return false;
  }
  return true;
}

function isOfficialNo1Record(snapshot, { teamId } = {}) {
  if (!matchesScope(snapshot, teamId)) return false;
  if (!VALID_CATEGORIES.has(snapshot.category)) return false;
  if (typeof snapshot.playerId !== 'string' || !snapshot.playerId) return false;
  if (snapshot.rank !== undefined && snapshot.rank !== null && snapshot.rank !== 1) return false;
  return normalizeSnapshotDate(snapshot.snapshotDate) !== null;
}

function normalizedSnapshots(snapshots = [], { teamId } = {}) {
  if (!Array.isArray(snapshots)) return [];
  const result = [];
  for (const snapshot of snapshots) {
    if (!matchesScope(snapshot, teamId) || !VALID_CATEGORIES.has(snapshot.category)) continue;
    const snapshotDate = normalizeSnapshotDate(snapshot.snapshotDate);
    if (!snapshotDate) continue;
    result.push({ ...snapshot, snapshotDate });
  }
  return result;
}

export function workspaceRankingLeaders(data = {}) {
  const totals = playerTotals(data);
  return Object.entries(rankingSnapshotCategories).map(([category, metric]) => {
    const leader = rankPlayers(totals, category, metric, defaultQualification)[0];
    return { category, metric, playerId: leader?.id || null };
  });
}

export function totalNo1Days(snapshots, playerId, options = {}) {
  if (typeof playerId !== 'string' || !playerId) return 0;
  const dates = new Set();
  for (const snapshot of normalizedSnapshots(snapshots, options)) {
    if (isOfficialNo1Record(snapshot, options) && snapshot.playerId === playerId) {
      dates.add(snapshot.snapshotDate);
    }
  }
  return dates.size;
}

export async function upsertDailyTeamSnapshot(model, snapshot) {
  const filter = {
    snapshotDate: snapshot.snapshotDate,
    scope: 'team',
    teamId: snapshot.teamId,
    category: snapshot.category,
  };
  try {
    const result = await model.updateOne(filter, { $setOnInsert: snapshot }, { upsert: true });
    return Number(result.upsertedCount || 0);
  } catch (error) {
    if (error?.code !== 11000) throw error;
    if (await model.exists(filter)) return 0;
    throw error;
  }
}

function consecutiveDays(dates) {
  if (!dates.length) return { current: 0, longest: 0 };
  const ordered = [...new Set(dates)].sort();
  let longest = 1;
  let run = 1;
  for (let index = 1; index < ordered.length; index++) {
    const previous = Date.parse(`${ordered[index - 1]}T00:00:00.000Z`);
    const current = Date.parse(`${ordered[index]}T00:00:00.000Z`);
    run = current - previous === 86400000 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return { current: run, longest };
}

function monthlyHistory(dates) {
  const counts = new Map();
  for (const date of new Set(dates)) {
    const month = date.slice(0, 7);
    counts.set(month, (counts.get(month) || 0) + 1);
  }
  return [...counts]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([month, days]) => ({ month, days }));
}

export function no1Legacy(
  snapshots,
  playerId,
  asOfDateOrOptions = utcSnapshotDate(),
  maybeOptions = {},
) {
  const asOfDate =
    typeof asOfDateOrOptions === 'string'
      ? normalizeSnapshotDate(asOfDateOrOptions) || utcSnapshotDate()
      : utcSnapshotDate();
  const options =
    typeof asOfDateOrOptions === 'object' && asOfDateOrOptions !== null
      ? asOfDateOrOptions
      : maybeOptions;
  const scoped = normalizedSnapshots(snapshots, options);

  return Object.keys(rankingSnapshotCategories).map((category) => {
    const categorySnapshots = scoped.filter((snapshot) => snapshot.category === category);
    const playerSnapshots = categorySnapshots.filter(
      (snapshot) =>
        typeof playerId === 'string' &&
        playerId.length > 0 &&
        snapshot.playerId === playerId &&
        isOfficialNo1Record(snapshot, options),
    );
    const dates = [...new Set(playerSnapshots.map((snapshot) => snapshot.snapshotDate))].sort();
    const streaks = consecutiveDays(dates);
    const latestCategoryDate =
      categorySnapshots
        .map((snapshot) => snapshot.snapshotDate)
        .sort()
        .at(-1) || null;
    return {
      category,
      totalDays: dates.length,
      currentStreak:
        latestCategoryDate === asOfDate && dates.at(-1) === latestCategoryDate
          ? streaks.current
          : 0,
      longestStreak: streaks.longest,
      firstDate: dates[0] || null,
      latestDate: dates.at(-1) || null,
      monthlyHistory: monthlyHistory(dates),
    };
  });
}

/**
 * Computes distinct UTC days spent at No. 1 per player ID and ranking category metric key.
 * Deduplicates by (team, category, playerId, UTC date) and counts only official rank-1 entries.
 */
export function no1DaysByPlayer(snapshots, options = {}) {
  const dateSets = new Map();
  for (const snapshot of normalizedSnapshots(snapshots, options)) {
    if (!isOfficialNo1Record(snapshot, options)) continue;
    let byCategory = dateSets.get(snapshot.playerId);
    if (!byCategory) {
      byCategory = new Map(
        Object.keys(rankingSnapshotCategories).map((category) => [category, new Set()]),
      );
      dateSets.set(snapshot.playerId, byCategory);
    }
    byCategory.get(snapshot.category).add(snapshot.snapshotDate);
  }

  const result = {};
  for (const [playerId, byCategory] of dateSets.entries()) {
    result[playerId] = Object.fromEntries(
      Object.entries(rankingSnapshotCategories).map(([category, metric]) => [
        metric,
        byCategory.get(category).size,
      ]),
    );
  }
  return result;
}

/** Returns the latest official snapshot entry per ranking category. */
export function currentCategoryLeaders(snapshots, options = {}) {
  const leaders = {};
  for (const snapshot of normalizedSnapshots(snapshots, options)) {
    if (
      snapshot.rank !== undefined &&
      snapshot.rank !== null &&
      snapshot.rank !== 1
    ) {
      continue;
    }
    if (
      !leaders[snapshot.category] ||
      leaders[snapshot.category].snapshotDate < snapshot.snapshotDate
    ) {
      leaders[snapshot.category] = {
        playerId: snapshot.playerId || null,
        snapshotDate: snapshot.snapshotDate,
      };
    }
  }
  return leaders;
}
