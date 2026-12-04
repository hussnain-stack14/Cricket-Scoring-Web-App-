import test from 'node:test';
import assert from 'node:assert/strict';
import { RankingSnapshot } from '../backend/models.js';
import {
  no1Legacy,
  totalNo1Days,
  upsertDailyTeamSnapshot,
  utcSnapshotDate,
  workspaceRankingLeaders,
} from '../lib/rankingHistory.js';

function rankingWorkspace() {
  const players = ['a1', 'a2', 'b1', 'b2'].map((id) => ({ id, name: id }));
  const data = { players, matches: [], innings: [], events: [] };
  for (let matchNumber = 0; matchNumber < 4; matchNumber++) {
    const matchId = `match-${matchNumber}`;
    const teams = [
      { id: 'club-a', name: 'Club A', squad: players.slice(0, 2) },
      { id: 'club-b', name: 'Club B', squad: players.slice(2) },
    ];
    data.matches.push({
      id: matchId,
      status: 'completed',
      firstBat: 0,
      rules: { overs: 4, size: 2, maxBowler: 4, freeHit: true },
      teams,
    });
    let sequence = 0;
    for (const [index, battingTeam] of [teams[0], teams[1]].entries()) {
      const fieldingTeam = teams[1 - index];
      const inningId = `${matchId}-innings-${index + 1}`;
      data.innings.push({
        id: inningId,
        matchId,
        number: index + 1,
        striker: battingTeam.squad[0].id,
        nonStriker: battingTeam.squad[1].id,
        bowler: fieldingTeam.squad[0].id,
      });
      for (let ball = 0; ball < 24; ball++) {
        data.events.push({
          id: `${matchId}-event-${++sequence}`,
          workspaceId: 'local-workspace',
          matchId,
          inningsId: inningId,
          seq: sequence,
          type: 'delivery',
          bat: 0,
          extra: 'none',
          extraRuns: 0,
          running: 0,
        });
        if ((ball + 1) % 6 === 0 && ball < 23) {
          data.events.push({
            id: `${matchId}-event-${++sequence}`,
            workspaceId: 'local-workspace',
            matchId,
            inningsId: inningId,
            seq: sequence,
            type: 'bowler',
            player: fieldingTeam.squad[((ball + 1) / 6) % 2].id,
          });
        }
      }
    }
  }
  return data;
}

test('No. 1 legacy counts separate periods, current streaks, and each category independently', () => {
  const snapshots = [
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-01' },
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-02' },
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
    monthlyHistory: [{ month: '2026-12', days: 4 }],
  });
  assert.equal(bowling.totalDays, 1);
  assert.equal(bowling.longestStreak, 1);
  assert.equal(no1Legacy(snapshots, 'a', '2026-12-05')[1].currentStreak, 1);
  assert.equal(allRounders.totalDays, 0);
});

test('overall No. 1 days count each official UTC date once across ranking categories', () => {
  const snapshots = [
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-01' },
    { category: 'Bowlers', playerId: 'a', snapshotDate: '2026-12-01' },
    { category: 'All-Rounders', playerId: 'a', snapshotDate: '2026-12-02' },
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-01' },
    { category: 'Batters', playerId: 'b', snapshotDate: '2026-12-03' },
    { category: 'Unranked', playerId: 'a', snapshotDate: '2026-12-04' },
  ];

  assert.equal(totalNo1Days(snapshots, 'a'), 2);
  assert.equal(totalNo1Days(snapshots, 'b'), 1);
});

test('workspace leaders use the existing ranking and tie rules across its clubs', () => {
  const leaders = workspaceRankingLeaders(rankingWorkspace());
  assert.deepEqual(
    leaders.map(({ category, playerId }) => [category, playerId]),
    [
      ['Batters', 'a1'],
      ['Bowlers', 'a1'],
      ['All-Rounders', 'a1'],
    ],
  );
});

test('missed offline snapshot dates reset the current streak without losing total days', () => {
  const snapshots = [
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-02' },
    { category: 'Batters', playerId: 'a', snapshotDate: '2026-12-03' },
  ];
  const batting = no1Legacy(snapshots, 'a', '2026-12-04')[0];
  assert.equal(batting.totalDays, 2);
  assert.equal(batting.currentStreak, 0);
  assert.equal(batting.firstDate, '2026-12-02');
});

test('daily snapshot upserts preserve the first result and tolerate a duplicate-key race', async () => {
  const rows = [];
  const model = {
    async updateOne(filter, update) {
      if (rows.some((row) => Object.entries(filter).every(([key, value]) => row[key] === value))) {
        throw Object.assign(new Error('duplicate key'), { code: 11000 });
      }
      rows.push(update.$setOnInsert);
      return { upsertedCount: 1 };
    },
    async exists(filter) {
      return rows.some((row) => Object.entries(filter).every(([key, value]) => row[key] === value));
    },
  };
  const snapshot = {
    snapshotDate: '2026-12-04',
    scope: 'team',
    teamId: 'account-workspace',
    category: 'Batters',
    metric: 'battingPerformance',
    playerId: 'a1',
    engineVersion: 'crease-rating-v1',
  };
  assert.equal(await upsertDailyTeamSnapshot(model, snapshot), 1);
  assert.equal(await upsertDailyTeamSnapshot(model, { ...snapshot, playerId: 'b1' }), 0);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].playerId, 'a1');
});

test('database uniqueness prevents duplicate official snapshots for a workspace category and date', () => {
  const hasUniqueDailyKey = RankingSnapshot.schema
    .indexes()
    .some(
      ([keys, options]) =>
        options.unique === true &&
        keys.snapshotDate === 1 &&
        keys.scope === 1 &&
        keys.teamId === 1 &&
        keys.category === 1,
    );
  assert.equal(hasUniqueDailyKey, true);
});

test('snapshot dates always use the UTC calendar day', () => {
  assert.equal(utcSnapshotDate(new Date('2026-12-01T23:59:59-11:00')), '2026-12-02');
});
