import { defaultQualification, playerTotals, rankPlayers } from './leaderboards.js';

export const rankingSnapshotCategories = {
  Batters: 'battingPerformance',
  Bowlers: 'bowlingPerformance',
  'All-Rounders': 'allRounderRating',
};

export function utcSnapshotDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function teamRankingLeaders(data, teamId) {
  const totals = playerTotals(data, { teamId });
  return Object.entries(rankingSnapshotCategories).map(([category, metric]) => {
    const leader = rankPlayers(totals, category, metric, defaultQualification)[0];
    return { category, metric, playerId: leader?.id || null };
  });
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

function periods(dates) {
  const ordered = [...new Set(dates)].sort();
  if (!ordered.length) return [];
  const result = [];
  let start = ordered[0];
  let end = ordered[0];
  let days = 1;
  for (let index = 1; index < ordered.length; index++) {
    const previous = Date.parse(`${ordered[index - 1]}T00:00:00.000Z`);
    const current = Date.parse(`${ordered[index]}T00:00:00.000Z`);
    if (current - previous === 86400000) {
      end = ordered[index];
      days++;
    } else {
      result.push({ start, end, days });
      start = ordered[index];
      end = ordered[index];
      days = 1;
    }
  }
  result.push({ start, end, days });
  return result;
}

export function no1Legacy(snapshots, playerId) {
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
        latestCategoryDate && dates.at(-1) === latestCategoryDate ? streaks.current : 0,
      longestStreak: streaks.longest,
      firstDate: dates[0] || null,
      latestDate: dates.at(-1) || null,
      periods: periods(dates),
    };
  });
}
