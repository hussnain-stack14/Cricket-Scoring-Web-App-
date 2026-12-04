import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canManagePublicShares,
  createShareToken,
  decryptShareToken,
  encryptShareToken,
  hashShareToken,
  isActivePublicShare,
  isValidShareToken,
} from '../backend/shareTokens.js';
import { publicMatchData, publicTeamData } from '../backend/publicShareData.js';

function publicRecord(teamId, table, recordId, data, updatedAt = '2026-12-01T10:00:00.000Z') {
  return { teamId, table, recordId, data, updatedAt };
}

function matchFixture({ id = 'match-1', teams, date = '2020-01-01', overs = 1 } = {}) {
  const sides =
    teams ||
    [
      { id: 'team-a', name: 'Royal Club', squad: ['a1', 'a2'].map((id) => ({ id, name: id })) },
      { id: 'team-b', name: 'Town CC', squad: ['b1', 'b2'].map((id) => ({ id, name: id })) },
    ];
  const match = {
    id,
    status: 'completed',
    date,
    venue: 'Ground',
    toss: 0,
    decision: 'bat',
    firstBat: 0,
    rules: { overs, size: 2, maxBowler: 1, freeHit: false },
    teams: sides,
  };
  const innings = [
    { id: `${id}-inn-1`, matchId: id, number: 1, striker: 'a1', nonStriker: 'a2', bowler: 'b1' },
    { id: `${id}-inn-2`, matchId: id, number: 2, striker: 'b1', nonStriker: 'b2', bowler: 'a1' },
  ];
  let seq = 0;
  const events = innings.flatMap((inning) =>
    Array.from({ length: 6 }, () => ({
      id: `${id}-event-${++seq}`,
      matchId: id,
      inningsId: inning.id,
      seq,
      type: 'delivery',
      bat: 1,
      extra: 'none',
      extraRuns: 0,
      running: 1,
    })),
  );
  return { match, innings, events };
}

test('share tokens are unpredictable, hashable, encrypted at rest, and tamper evident', () => {
  const secret = 'a-test-only-session-secret-that-is-long-enough';
  const first = createShareToken();
  const second = createShareToken();
  assert.equal(isValidShareToken(first), true);
  assert.notEqual(first, second);
  assert.equal(hashShareToken(first).length, 64);
  const encrypted = encryptShareToken(first, secret);
  assert.notEqual(encrypted, first);
  assert.equal(decryptShareToken(encrypted, secret), first);
  const tampered = encrypted.split('.');
  tampered[2] = `${tampered[2][0] === 'A' ? 'B' : 'A'}${tampered[2].slice(1)}`;
  assert.throws(() => decryptShareToken(tampered.join('.'), secret));
  assert.throws(() => hashShareToken('guessable-token'));
});

test('sharing permission and revocation/expiration checks fail closed', () => {
  assert.equal(canManagePublicShares({ teamId: 'account-a', role: 'owner' }), true);
  assert.equal(canManagePublicShares({ teamId: 'account-a', role: 'scorer' }), true);
  assert.equal(canManagePublicShares({ teamId: 'account-a', role: 'viewer' }), false);
  assert.equal(canManagePublicShares({ role: 'owner' }), false);
  assert.equal(isActivePublicShare({ revokedAt: null, expiresAt: null }), true);
  assert.equal(isActivePublicShare({ revokedAt: new Date(), expiresAt: null }), false);
  assert.equal(
    isActivePublicShare({ revokedAt: null, expiresAt: new Date('2020-01-01') }, Date.now()),
    false,
  );
});

test('public match data uses replayed score and omits account and record identifiers', () => {
  const fixture = matchFixture({ date: '2026-12-01' });
  const ownerRecords = [
    publicRecord('account-a', 'matches', fixture.match.id, {
      ...fixture.match,
      contactEmail: 'private@example.test',
    }),
    ...fixture.innings.map((inning) =>
      publicRecord('account-a', 'innings', inning.id, { ...inning, workspaceId: 'private-workspace' }),
    ),
    ...fixture.events.map((event) =>
      publicRecord('account-a', 'events', event.id, { ...event, workspaceId: 'private-workspace' }),
    ),
  ];
  const before = JSON.stringify(ownerRecords);
  const view = publicMatchData({
    matchRecord: ownerRecords[0],
    inningRecords: ownerRecords.filter((record) => record.table === 'innings'),
    eventRecords: ownerRecords.filter((record) => record.table === 'events'),
    teamRecords: [
      publicRecord('account-a', 'teams', 'team-a', {
        name: 'Royal Club',
        logo: 'data:image/png;base64,YQ==',
        privateEmail: 'hidden@example.test',
      }),
    ],
  });

  assert.equal(view.match.status, 'completed');
  assert.equal(view.innings[0].runs, 6);
  assert.equal(view.innings[1].runs, 6);
  assert.equal(view.result, 'Match tied');
  assert.equal(view.scorecard.innings.length, 2);
  assert.equal(view.scorecard.toss, 'Royal Club won the toss and elected to bat');
  assert.equal(view.scorecard.innings[0].runs, 6);
  assert.equal(view.match.teams[0].logo, 'data:image/png;base64,YQ==');
  const serialized = JSON.stringify(view);
  assert.equal(serialized.includes('account-a'), false);
  assert.equal(serialized.includes('private-workspace'), false);
  assert.equal(serialized.includes('private@example.test'), false);
  assert.equal(serialized.includes('hidden@example.test'), false);
  assert.equal(JSON.stringify(ownerRecords), before);
});

test('a shared match payload advances from live innings to the final scorecard', () => {
  const fixture = matchFixture();
  const liveMatch = publicMatchData({
    matchRecord: publicRecord('account-a', 'matches', fixture.match.id, {
      ...fixture.match,
      status: 'live',
    }),
    inningRecords: [fixture.innings[0]].map((inning) =>
      publicRecord('account-a', 'innings', inning.id, inning),
    ),
    eventRecords: fixture.events
      .filter((event) => event.inningsId === fixture.innings[0].id)
      .map((event) => publicRecord('account-a', 'events', event.id, event)),
    teamRecords: [],
  });
  const finalMatch = publicMatchData({
    matchRecord: publicRecord('account-a', 'matches', fixture.match.id, fixture.match),
    inningRecords: fixture.innings.map((inning) =>
      publicRecord('account-a', 'innings', inning.id, inning),
    ),
    eventRecords: fixture.events.map((event) =>
      publicRecord('account-a', 'events', event.id, event),
    ),
    teamRecords: [],
  });

  assert.equal(liveMatch.match.status, 'live');
  assert.equal(liveMatch.scorecard, null);
  assert.equal(liveMatch.innings.length, 1);
  assert.equal(finalMatch.match.status, 'completed');
  assert.equal(finalMatch.scorecard.innings.length, 2);
});

test('public team statistics isolate the selected team and apply real filters', () => {
  const selected = matchFixture({ date: '2026-12-01' });
  const foreign = matchFixture({
    id: 'match-foreign',
    date: '2026-12-01',
    teams: [
      { id: 'team-c', name: 'Visitors', squad: ['c1', 'c2'].map((id) => ({ id, name: id })) },
      { id: 'team-d', name: 'Rivals', squad: ['d1', 'd2'].map((id) => ({ id, name: id })) },
    ],
  });
  const matchRecords = [
    publicRecord('account-a', 'matches', selected.match.id, selected.match),
    publicRecord('account-a', 'matches', foreign.match.id, foreign.match),
  ];
  const inningRecords = [...selected.innings, ...foreign.innings].map((inning) =>
    publicRecord('account-a', 'innings', inning.id, inning),
  );
  const eventRecords = [...selected.events, ...foreign.events].map((event) =>
    publicRecord('account-a', 'events', event.id, event),
  );
  const options = {
    teamRecord: publicRecord('account-a', 'teams', 'team-a', {
      id: 'team-a',
      name: 'Royal Club',
      email: 'private@example.test',
    }),
    matchRecords,
    inningRecords,
    eventRecords,
    now: new Date('2027-01-30T00:00:00.000Z'),
  };
  const result = publicTeamData(options);
  assert.equal(result.stats.matches, 1);
  assert.equal(result.stats.tied, 1);
  assert.equal(result.stats.runs, 6);
  assert.equal(
    result.stats.batting.some((row) => row.name === 'c1'),
    false,
  );
  assert.ok('innings' in result.stats.batting[0]);
  assert.ok('highest' in result.stats.batting[0]);
  assert.ok('bestFigures' in result.stats.bowling[0]);
  assert.ok('maidens' in result.stats.bowling[0]);
  assert.equal(
    [...result.stats.batting, ...result.stats.bowling].some(
      (row) => 'id' in row || 'photo' in row || 'role' in row,
    ),
    false,
  );
  assert.equal(JSON.stringify(result).includes('private@example.test'), false);
  assert.equal(JSON.stringify(result).includes('team-a'), false);

  const wrongFormat = publicTeamData({ ...options, format: '2' });
  assert.equal(wrongFormat.stats.matches, 0);
  const filteredByTime = publicTeamData({ ...options, period: '30' });
  assert.equal(filteredByTime.stats.matches, 0);
});
