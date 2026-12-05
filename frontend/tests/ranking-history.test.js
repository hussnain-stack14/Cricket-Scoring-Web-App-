import test from 'node:test';
import assert from 'node:assert/strict';
import { RankingSnapshot } from '../backend/models.js';
import {
  ensureDailyTeamSnapshots,
  recordAllTeamSnapshots,
  workspaceDataFromSyncRecords,
} from '../backend/rankingSnapshots.js';
import {
  no1DaysByPlayer,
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

test('no1DaysByPlayer counts 12 distinct dates, 1 date, duplicates once, and ignores rank #2 and missing history', () => {
  const twelveDates = Array.from({ length: 12 }, (_, index) => ({
    scope: 'team',
    teamId: 'team-1',
    category: 'Batters',
    playerId: 'player-12',
    snapshotDate: `2026-11-${String(index + 1).padStart(2, '0')}`,
  }));
  const snapshots = [
    ...twelveDates,
    // Duplicate snapshot on the same date must still count once.
    {
      scope: 'team',
      teamId: 'team-1',
      category: 'Batters',
      playerId: 'player-12',
      snapshotDate: '2026-11-01',
    },
    // Single date in Bowlers.
    {
      scope: 'team',
      teamId: 'team-1',
      category: 'Bowlers',
      playerId: 'player-1',
      snapshotDate: '2026-11-15',
    },
    // Player ranked #2 must count zero days.
    {
      scope: 'team',
      teamId: 'team-1',
      category: 'Batters',
      playerId: 'player-second',
      rank: 2,
      snapshotDate: '2026-11-15',
    },
    // Player ranked #1 in All-Rounders with explicit rank: 1.
    {
      scope: 'team',
      teamId: 'team-1',
      category: 'All-Rounders',
      playerId: 'player-12',
      rank: 1,
      snapshotDate: '2026-11-20',
    },
  ];

  const byPlayer = no1DaysByPlayer(snapshots, { teamId: 'team-1' });
  assert.deepEqual(byPlayer['player-12'], {
    battingPerformance: 12,
    bowlingPerformance: 0,
    allRounderRating: 1,
  });
  assert.deepEqual(byPlayer['player-1'], {
    battingPerformance: 0,
    bowlingPerformance: 1,
    allRounderRating: 0,
  });
  assert.equal(byPlayer['player-second'], undefined);
  assert.equal(byPlayer['never-ranked'], undefined);
  assert.deepEqual(no1DaysByPlayer([], { teamId: 'team-1' }), {});
});

test('no1DaysByPlayer isolates teams, categories, duplicate player names, and UTC boundaries', () => {
  const snapshots = [
    // Different teams must not bleed across teamId boundaries.
    { scope: 'team', teamId: 'team-a', category: 'Batters', playerId: 'p1', snapshotDate: '2026-12-01' },
    { scope: 'team', teamId: 'team-b', category: 'Batters', playerId: 'p1', snapshotDate: '2026-12-02' },
    // Different players sharing the same display name remain completely separate by playerId.
    { scope: 'team', teamId: 'team-a', category: 'Bowlers', playerId: 'ali-1', playerName: 'Ali', snapshotDate: '2026-12-01' },
    { scope: 'team', teamId: 'team-a', category: 'Bowlers', playerId: 'ali-1', playerName: 'Ali', snapshotDate: '2026-12-02' },
    { scope: 'team', teamId: 'team-a', category: 'Bowlers', playerId: 'ali-2', playerName: 'Ali', snapshotDate: '2026-12-03' },
    // UTC date boundaries: both resolve to 2026-12-02 UTC so they count once, while 2026-12-01T20:00Z is 2026-12-01.
    { scope: 'team', teamId: 'team-a', category: 'All-Rounders', playerId: 'utc-player', snapshotDate: '2026-12-01T23:59:59-11:00' },
    { scope: 'team', teamId: 'team-a', category: 'All-Rounders', playerId: 'utc-player', snapshotDate: '2026-12-02T00:10:00.000Z' },
    { scope: 'team', teamId: 'team-a', category: 'All-Rounders', playerId: 'utc-player', snapshotDate: new Date('2026-12-01T20:00:00.000Z') },
  ];

  const teamA = no1DaysByPlayer(snapshots, { teamId: 'team-a' });
  const teamB = no1DaysByPlayer(snapshots, { teamId: 'team-b' });

  assert.deepEqual(teamA.p1, {
    battingPerformance: 1,
    bowlingPerformance: 0,
    allRounderRating: 0,
  });
  assert.deepEqual(teamB.p1, {
    battingPerformance: 1,
    bowlingPerformance: 0,
    allRounderRating: 0,
  });
  assert.equal(teamA['ali-1'].bowlingPerformance, 2);
  assert.equal(teamA['ali-2'].bowlingPerformance, 1);
  assert.equal(teamA['utc-player'].allRounderRating, 2);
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

test('workspace leaders handle missing players and deleted records safely', () => {
  const workspace = rankingWorkspace();
  workspace.players = []; // Missing player profile records must not break squad stat aggregation.
  workspace.matches[0].deletedAt = '2026-12-01T00:00:00.000Z';
  const leaders = workspaceRankingLeaders(workspace);
  assert.equal(leaders.length, 3);
  assert.equal(leaders[0].playerId, 'a1');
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

test('ensureDailyTeamSnapshots and recordAllTeamSnapshots create isolated daily UTC snapshots without overwriting history', async () => {
  const workspace = rankingWorkspace();
  const syncRows = [
    ...workspace.players.map((data) => ({ teamId: 'team-1', table: 'players', recordId: data.id, data, deletedAt: null })),
    ...workspace.matches.map((data) => ({ teamId: 'team-1', table: 'matches', recordId: data.id, data, deletedAt: null })),
    ...workspace.innings.map((data) => ({ teamId: 'team-1', table: 'innings', recordId: data.id, data, deletedAt: null })),
    ...workspace.events.map((data) => ({ teamId: 'team-1', table: 'events', recordId: data.id, data, deletedAt: null })),
  ];
  const snapshotRows = [
    // Prior day's historical snapshot must never be overwritten.
    {
      snapshotDate: '2026-12-04',
      scope: 'team',
      teamId: 'team-1',
      category: 'Batters',
      metric: 'battingPerformance',
      playerId: 'legacy-leader',
      engineVersion: 'crease-rating-v1',
    },
  ];
  const models = {
    TeamAccount: {
      find() {
        return { lean: async () => [{ teamId: 'team-1' }, { teamId: 'team-empty' }] };
      },
    },
    SyncRecord: {
      find(query) {
        const filtered = syncRows.filter(
          (row) =>
            row.teamId === query.teamId &&
            query.table.$in.includes(row.table) &&
            row.deletedAt === null,
        );
        return { lean: async () => filtered };
      },
    },
    RankingSnapshot: {
      async countDocuments(filter) {
        return snapshotRows.filter((row) =>
          Object.entries(filter).every(([key, value]) => row[key] === value),
        ).length;
      },
      async exists(filter) {
        return snapshotRows.some((row) =>
          Object.entries(filter).every(([key, value]) => row[key] === value),
        );
      },
      async updateOne(filter, update) {
        const existing = snapshotRows.some((row) =>
          Object.entries(filter).every(([key, value]) => row[key] === value),
        );
        if (existing) return { upsertedCount: 0 };
        snapshotRows.push(update.$setOnInsert);
        return { upsertedCount: 1 };
      },
    },
  };

  // Sync fallback skips an empty team with no prior tracking so null isn't locked prematurely.
  const emptyResult = await ensureDailyTeamSnapshots({
    teamId: 'team-empty',
    snapshotDate: '2026-12-05',
    skipIfAllNull: true,
    models,
  });
  assert.equal(emptyResult.created, 0);
  assert.equal(emptyResult.skipped, true);

  // Scheduled cron records all teams (3 categories for team-1, 3 official null records for team-empty).
  const cronResult = await recordAllTeamSnapshots({ snapshotDate: '2026-12-05', models });
  assert.equal(cronResult.teamsProcessed, 2);
  assert.equal(cronResult.snapshotsCreated, 6);

  // Re-running on the same UTC date creates zero duplicates and keeps yesterday intact.
  const secondRun = await recordAllTeamSnapshots({ snapshotDate: '2026-12-05', models });
  assert.equal(secondRun.snapshotsCreated, 0);
  assert.equal(snapshotRows.find((row) => row.snapshotDate === '2026-12-04').playerId, 'legacy-leader');

  const team1Days = no1DaysByPlayer(snapshotRows, { teamId: 'team-1' });
  assert.deepEqual(team1Days.a1, {
    battingPerformance: 1,
    bowlingPerformance: 1,
    allRounderRating: 1,
  });
  assert.deepEqual(team1Days['legacy-leader'], {
    battingPerformance: 1,
    bowlingPerformance: 0,
    allRounderRating: 0,
  });

  // Ensure recordId fallback works if a SyncRecord's data lacks id.
  const normalized = workspaceDataFromSyncRecords([
    { table: 'players', recordId: 'p-fallback', data: { name: 'Fallback' } },
    { table: 'players', recordId: 'bad', data: null },
  ]);
  assert.deepEqual(normalized.players, [{ name: 'Fallback', id: 'p-fallback' }]);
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
