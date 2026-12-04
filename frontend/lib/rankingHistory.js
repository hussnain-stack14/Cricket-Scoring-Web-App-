import { defaultQualification, playerTotals, rankPlayers } from './leaderboards.js';

export const rankingSnapshotCategories = {
  Batters: 'battingPerformance',
  Bowlers: 'bowlingPerformance',
  'All-Rounders': 'allRounderRating',
};

export function utcSnapshotDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function workspaceRankingLeaders(data) {
  const totals = playerTotals(data);
  return Object.entries(rankingSnapshotCategories).map(([category, metric]) => {
    const leader = rankPlayers(totals, category, metric, defaultQualification)[0];
    return { category, metric, playerId: leader?.id || null };
  });
}

export function totalNo1Days(snapshots, playerId) {
  const categories = new Set(Object.keys(rankingSnapshotCategories));
  return new Set(
    snapshots
      .filter(
        (snapshot) => snapshot.playerId === playerId && categories.has(snapshot.category),
      )
      .map((snapshot) => snapshot.snapshotDate),
  ).size;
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

export function no1Legacy(snapshots, playerId, asOfDate = utcSnapshotDate()) {
  return Object.keys(rankingSnapshotCategories).map((category) => {
    const categorySnapshots = snapshots.filter((snapshot) => snapshot.category === category);
    const playerSnapshots = categorySnapshots.filter((snapshot) => snapshot.playerId === playerId);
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
