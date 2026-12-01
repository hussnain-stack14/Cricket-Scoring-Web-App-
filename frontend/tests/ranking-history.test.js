import test from 'node:test';
import assert from 'node:assert/strict';
import { no1Legacy, utcSnapshotDate } from '../lib/rankingHistory.js';

test('No. 1 legacy counts separate periods, current streaks, and each category independently', () => {
  const snapshots = [
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-01' },
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-02' },
    { category: 'Batters', playerId: 'b', snapshotDate: '2026-12-03' },
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-04' },
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-05' },
    // A null leader is an official snapshot: nobody qualified that day.
    { category: 'Batters', playerId: null, snapshotDate: '2026-12-06' },
    { category: 'Bowlers', playerId: 'a', snapshotDate: '2026-12-05' },
    // Database uniqueness prevents this in production; historical input is still de-duplicated safely.
    { category: 'Bowlers', playerId: 'a', snapshotDate: '2026-12-05' },
  ];
  const [batting, bowling, allRounders] = no1Legacy(snapshots, 'a');
  assert.deepEqual(batting, {
    category: 'Batters',
    totalDays: 4,
    currentStreak: 0,
    longestStreak: 2,
    firstDate: '2026-12-01',
    latestDate: '2026-12-05',
    periods: [
      { start: '2026-12-01', end: '2026-12-02', days: 2 },
      { start: '2026-12-04', end: '2026-12-05', days: 2 },
    ],
  });
  assert.equal(bowling.totalDays, 1);
  assert.equal(bowling.longestStreak, 1);
  assert.equal(allRounders.totalDays, 0);
});

test('snapshot dates always use the UTC calendar day', () => {
  assert.equal(utcSnapshotDate(new Date('2026-12-01T23:59:59-11:00')), '2026-12-02');
});
