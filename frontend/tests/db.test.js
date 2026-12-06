import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import Dexie from 'dexie';
import {
  activeLiveMatchCount,
  db,
  createWorkspace,
  activateAccountWorkspace,
  saveRecord,
  saveTeam,
  createMatch,
  changeMatch,
  addMatchPlayer,
  deleteRecord,
  all,
  exportBackup,
  importBackup,
  validateBackup,
  uuid,
} from '../lib/db.js';
import { pushChanges } from '../lib/sync.js';
import { matchStates } from '../lib/engine.js';
test('workspace isolation, transaction rollback, revisions, undo, backup and finalization', async () => {
  await db.delete();
  await db.open();
  const w = await createWorkspace('Scorer');
  assert.equal((await all(w.id)).players.length, 0);
  const ps = [];
  for (let n = 0; n < 4; n++) ps.push(await saveRecord(w.id, 'players', { name: `Player ${n}` }));
  const teams = [];
  for (let n = 0; n < 2; n++) {
    const t = { id: uuid(), name: `Team ${n}` };
    await saveTeam(
      w.id,
      t,
      ps.slice(n * 2, n * 2 + 2).map((p) => p.id),
    );
    teams.push({ ...t, squad: ps.slice(n * 2, n * 2 + 2) });
  }
  await assert.rejects(saveRecord(uuid(), 'players', { ...ps[0], name: 'Overwrite' }));
  let m = await createMatch(
    w.id,
    {
      teams,
      date: '2026-10-21',
      firstBat: 0,
      rules: { overs: 1, size: 2, maxBowler: 1, freeHit: true },
    },
    { striker: ps[0].id, nonStriker: ps[1].id, bowler: ps[2].id },
  );
  const deliver = (event) =>
    changeMatch(w.id, m.id, m.revision, {
      type: 'event',
      event: {
        id: uuid(),
        type: 'delivery',
        bat: 0,
        extra: 'none',
        extraRuns: 0,
        running: 0,
        ...event,
      },
    });
  const original = m;
  m = await deliver({ bat: 4, boundary: true });
  await assert.rejects(
    changeMatch(w.id, m.id, original.revision, {
      type: 'event',
      event: { id: uuid(), type: 'delivery' },
    }),
    /another tab/,
  );
  for (let i = 1; i < 6; i++) m = await deliver({});
  await assert.rejects(deliver({}), /innings is complete/i);
  m = await changeMatch(w.id, m.id, m.revision, {
    type: 'startChase',
    opening: { striker: ps[2].id, nonStriker: ps[3].id, bowler: ps[0].id },
  });
  m = await deliver({ bat: 6, boundary: true });
  m = await changeMatch(w.id, m.id, m.revision, { type: 'finalize' });
  assert.equal(
    (await changeMatch(w.id, m.id, m.revision, { type: 'finalize' })).revision,
    m.revision,
  );
  assert.equal((await all(w.id)).matches.filter((x) => x.status === 'completed').length, 1);
  const backup = await exportBackup(w);
  delete backup.matches[0].syncSnapshot;
  validateBackup(backup);
  await db.syncMeta.put({
    workspaceId: w.id,
    teamId: 'restore-account',
    role: 'owner',
    revisions: {},
    conflicts: [],
  });
  await importBackup(w.id, backup);
  assert.equal((await all(w.id)).events.length, 7);
  m = (await all(w.id)).matches[0];
  assert.deepEqual(m.syncSnapshot, { innings: 2, events: 7, verified: true });
  const restoredPending = await db.pendingChanges.where({ workspaceId: w.id }).toArray();
  assert.equal(restoredPending.length, tablesCount(backup));
  assert.deepEqual(restoredPending.find((change) => change.table === 'matches').data.syncSnapshot, {
    innings: 2,
    events: 7,
    verified: true,
  });
  const bad = structuredClone(backup);
  bad.events[0].inningsId = uuid();
  await assert.rejects(importBackup(w.id, bad));
  assert.equal((await all(w.id)).events.length, 7);
  const broken = structuredClone(backup);
  broken.players[0].id = broken.players[1].id;
  assert.throws(() => validateBackup(broken));
  m = await changeMatch(w.id, m.id, m.revision, { type: 'reopen' });
  m = await changeMatch(w.id, m.id, m.revision, { type: 'undo' });
  assert.equal((await all(w.id)).events.length, 6);
  assert.equal((await all(w.id)).audits.length, 1);
  // Inject a storage error after a mutation to prove transaction rollback.
  const before = (await all(w.id)).players.length;
  await assert.rejects(
    db.transaction('rw', db.players, async () => {
      await db.players.add({ id: uuid(), workspaceId: w.id, name: 'Must roll back' });
      throw new Error('Simulated quota failure');
    }),
  );
  assert.equal((await all(w.id)).players.length, before);
  db.close();
  await db.open();
  assert.equal((await all(w.id)).matches.length, 1);
  await db.delete();
});

test('active live match count handles missing and switched workspaces and a closed database', async () => {
  await db.delete();
  await db.open();
  await db.matches.bulkPut([
    { id: 'live-first', workspaceId: 'first', status: 'live' },
    { id: 'live-second', workspaceId: 'second', status: 'live' },
    { id: 'completed-second', workspaceId: 'second', status: 'completed' },
    { id: 'deleted-live-second', workspaceId: 'second', status: 'live', deletedAt: 'deleted' },
  ]);

  assert.equal(await activeLiveMatchCount(), 0);
  await db.appState.put({ id: 'active-workspace', workspaceId: 'first' });
  assert.equal(await activeLiveMatchCount(), 1);
  await db.appState.put({ id: 'active-workspace', workspaceId: 'second' });
  assert.equal(await activeLiveMatchCount(), 1);

  await db.close();
  assert.equal(await activeLiveMatchCount(), 1);
  assert.equal(db.isOpen(), true);
  await db.delete();
});

test('player and team profile edits preserve stable IDs and historical match references', async () => {
  await db.delete();
  await db.open();
  const w = await activateAccountWorkspace('profile-edit-test-account', 'Profile edit test', {
    role: 'owner',
  });
  const player = await saveRecord(w.id, 'players', { name: 'Before rename' });
  const team = await saveRecord(w.id, 'teams', { name: 'Before team rename' });
  const opponent = await saveRecord(w.id, 'teams', { name: 'Opponent' });
  await saveTeam(w.id, team, [player.id]);
  const match = await createMatch(w.id, {
    teams: [
      { ...team, squad: [player] },
      { ...opponent, squad: [] },
    ],
    date: '2026-10-24',
    firstBat: 0,
    rules: w.rules,
  });
  await db.pendingChanges.clear();

  await saveRecord(w.id, 'players', {
    ...player,
    name: 'After rename',
    photo: 'data:image/webp;base64,YWJj',
  });
  await saveRecord(w.id, 'teams', {
    ...team,
    name: 'After team rename',
    logo: 'data:image/webp;base64,ZGVm',
  });

  const storedPlayer = await db.players.get(player.id);
  const storedTeam = await db.teams.get(team.id);
  const storedMatch = await db.matches.get(match.id);
  const pending = await db.pendingChanges.where({ workspaceId: w.id }).toArray();
  assert.equal(storedPlayer.name, 'After rename');
  assert.equal(storedPlayer.photo, 'data:image/webp;base64,YWJj');
  assert.equal(storedTeam.name, 'After team rename');
  assert.equal(storedTeam.logo, 'data:image/webp;base64,ZGVm');
  assert.equal(storedMatch.teams[0].squad[0].id, player.id);
  assert.equal(storedMatch.teams[0].squad[0].name, 'Before rename');
  assert.ok(pending.some((change) => change.table === 'players' && change.recordId === player.id));
  assert.ok(pending.some((change) => change.table === 'teams' && change.recordId === team.id));
  db.close();
  await db.delete();
});

test('run-out completed runs persist offline, sync with the event, and survive undo and correction', async () => {
  await db.delete();
  await db.open();
  const priorFetch = globalThis.fetch;
  const w = await createWorkspace('Run-out scorer');
  await db.syncMeta.put({
    workspaceId: w.id,
    teamId: 'run-out-sync',
    role: 'owner',
    revisions: {},
    conflicts: [],
  });
  const players = [];
  for (let index = 0; index < 6; index++)
    players.push(await saveRecord(w.id, 'players', { name: `Player ${index}` }));
  const teams = [];
  for (let index = 0; index < 2; index++) {
    const team = { id: uuid(), name: `Side ${index}` };
    const squad = players.slice(index * 3, index * 3 + 3);
    await saveTeam(
      w.id,
      team,
      squad.map((player) => player.id),
    );
    teams.push({ ...team, squad });
  }
  let match = await createMatch(
    w.id,
    {
      teams,
      date: '2026-11-10',
      firstBat: 0,
      rules: { overs: 1, size: 3, maxBowler: 1, freeHit: true },
    },
    { striker: players[0].id, nonStriker: players[1].id, bowler: players[3].id },
  );
  const addRunOut = (completedRuns) =>
    changeMatch(w.id, match.id, match.revision, {
      type: 'event',
      event: {
        id: uuid(),
        type: 'delivery',
        bat: 0,
        extra: 'none',
        extraRuns: 0,
        running: 0,
        completedRuns,
        wicket: {
          kind: 'run out',
          player: players[1].id,
          survivorEnd: 'nonStriker',
        },
      },
    });
  const score = async () => {
    const data = await all(w.id);
    return matchStates(
      match,
      data.innings.filter((inning) => inning.matchId === match.id),
      data.events.filter((event) => event.matchId === match.id),
    )[0];
  };
  let pushed;
  globalThis.fetch = async (url, options = {}) => {
    assert.equal(url, '/api/sync/push');
    const changes = JSON.parse(options.body).changes;
    pushed = changes;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        applied: changes.map((change) => ({
          table: change.table,
          recordId: change.recordId,
          changeId: change.changeId,
          revision: change.baseRevision + 1,
        })),
        rejected: [],
      }),
    };
  };

  try {
    match = await addRunOut(2);
    assert.equal((await score()).runs, 2);
    assert.equal((await all(w.id)).events[0].completedRuns, 2);

    db.close();
    await db.open();
    match = (await all(w.id)).matches.find((record) => record.id === match.id);
    assert.equal((await score()).runs, 2);
    assert.equal((await pushChanges(w.id)).pushed > 0, true);
    assert.equal(
      pushed.find((change) => change.table === 'events' && !change.deleted).data.completedRuns,
      2,
    );
    assert.equal(await db.pendingChanges.where({ workspaceId: w.id }).count(), 0);

    match = await changeMatch(w.id, match.id, match.revision, { type: 'undo' });
    assert.equal((await score()).runs, 0);
    match = await addRunOut(1);
    assert.equal((await score()).runs, 1);
    const correctedEvent = (await all(w.id)).events.find(
      (event) => event.matchId === match.id && event.type === 'delivery',
    );
    assert.equal(correctedEvent.completedRuns, 1);

    db.close();
    await db.open();
    match = (await all(w.id)).matches.find((record) => record.id === match.id);
    assert.equal((await score()).runs, 1);
    await pushChanges(w.id);
    assert.ok(
      pushed.some(
        (change) =>
          change.table === 'events' && !change.deleted && change.data.completedRuns === 1,
      ),
    );
  } finally {
    globalThis.fetch = priorFetch;
    db.close();
    await db.delete();
  }
});

function tablesCount(backup) {
  return [
    'players',
    'teams',
    'memberships',
    'matches',
    'innings',
    'events',
    'audits',
    'drafts',
  ].reduce((total, table) => total + backup[table].length, 0);
}

test('version 1 migration preserves existing records', async () => {
  const old = new Dexie('crease-local');
  old.version(1).stores({
    workspaces: 'id',
    players: 'id,workspaceId',
    teams: 'id,workspaceId',
    memberships: 'id,workspaceId,teamId',
    matches: 'id,workspaceId',
    innings: 'id,workspaceId,matchId',
    events: 'id,workspaceId,matchId,inningsId',
    audits: 'id,workspaceId,matchId',
  });
  const id = uuid(),
    playerId = uuid();
  await old.workspaces.add({ id, name: 'Existing scorer' });
  await old.players.add({ id: playerId, workspaceId: id, name: 'Existing player' });
  old.close();
  await db.open();
  assert.equal((await all(id)).players[0].id, playerId);
  assert.equal((await all(id)).drafts.length, 0);
  await db.delete();
});

test('safe record deletion removes unused memberships and protects match history', async () => {
  await db.delete();
  await db.open();
  const w = await createWorkspace('Delete test');
  const players = [];
  for (let n = 0; n < 5; n++)
    players.push(await saveRecord(w.id, 'players', { name: `Player ${n}` }));
  const teams = [];
  for (let n = 0; n < 2; n++) {
    const team = { id: uuid(), name: `Team ${n}` };
    const members = n === 0 ? [players[0], players[1], players[4]] : players.slice(2, 4);
    await saveTeam(
      w.id,
      team,
      members.map((player) => player.id),
    );
    teams.push({ ...team, squad: members.slice(0, 2) });
  }
  const unusedTeam = { id: uuid(), name: 'Unused team' };
  await saveTeam(w.id, unusedTeam, []);
  await createMatch(
    w.id,
    {
      teams,
      date: '2026-10-21',
      firstBat: 0,
      rules: { overs: 1, size: 2, maxBowler: 1, freeHit: true },
    },
    { striker: players[0].id, nonStriker: players[1].id, bowler: players[2].id },
  );
  await assert.rejects(deleteRecord(w.id, 'players', players[0].id), /match history references it/);
  await assert.rejects(deleteRecord(w.id, 'teams', teams[0].id), /match history references it/);
  await deleteRecord(w.id, 'players', players[4].id);
  await deleteRecord(w.id, 'teams', unusedTeam.id);
  const data = await all(w.id);
  assert.equal(
    data.players.some((player) => player.id === players[4].id),
    false,
  );
  assert.equal(
    data.memberships.some((member) => member.playerId === players[4].id),
    false,
  );
  assert.equal(
    data.teams.some((team) => team.id === unusedTeam.id),
    false,
  );
  assert.equal(
    data.memberships.some((member) => member.teamId === unusedTeam.id),
    false,
  );
  assert.equal(data.matches.length, 1);
  await db.delete();
});

test('playerless match can add and select players during play without losing scorecard history', async () => {
  await db.delete();
  await db.open();
  const w = await createWorkspace('Quick match scorer');
  const teams = [];
  for (const name of ['Youngs Squad', 'Warriors']) {
    const team = await saveRecord(w.id, 'teams', { name });
    teams.push({ ...team, squad: [] });
  }
  let match = await createMatch(w.id, {
    teams,
    date: '2026-10-22',
    firstBat: 0,
    rules: { overs: 2, size: 3, maxBowler: 1, freeHit: true },
  });
  assert.equal(match.status, 'live');
  let state = (await all(w.id)).innings;
  let events = (await all(w.id)).events;
  const { matchStates } = await import('../lib/engine.js');
  let score = matchStates(match, state, events)[0];
  assert.equal(score.needBatter, 'striker');
  assert.equal(score.needBowler, true);

  async function register(team, name, selection) {
    const result = await addMatchPlayer(w.id, match.id, match.revision, team.id, {
      name,
      selection,
    });
    match = result.match;
    return result.player;
  }

  const striker = await register(teams[0], 'Quick Striker', { type: 'batter' });
  const nonStriker = await register(teams[0], 'Quick Partner', { type: 'batter' });
  const openingBowler = await register(teams[1], 'Opening Bowler', { type: 'bowler' });
  for (let ball = 0; ball < 5; ball++) {
    match = await changeMatch(w.id, match.id, match.revision, {
      type: 'event',
      event: {
        id: uuid(),
        type: 'delivery',
        bat: 0,
        extra: 'none',
        extraRuns: 0,
        running: 0,
      },
    });
  }
  match = await changeMatch(w.id, match.id, match.revision, {
    type: 'event',
    event: {
      id: uuid(),
      type: 'delivery',
      bat: 0,
      extra: 'none',
      extraRuns: 0,
      running: 0,
      wicket: { kind: 'bowled', player: striker.id },
    },
  });
  let data = await all(w.id);
  score = matchStates(match, data.innings, data.events)[0];
  assert.equal(score.needBatter, 'nonStriker');
  assert.equal(score.needBowler, true);

  const replacement = await register(teams[0], 'Replacement Batter', { type: 'batter' });
  const nextBowler = await register(teams[1], 'Next Bowler', { type: 'bowler' });
  assert.notEqual(openingBowler.id, nextBowler.id);
  assert.notEqual(nonStriker.id, replacement.id);
  match = await changeMatch(w.id, match.id, match.revision, {
    type: 'event',
    event: {
      id: uuid(),
      type: 'delivery',
      bat: 1,
      extra: 'none',
      extraRuns: 0,
      running: 1,
    },
  });
  data = await all(w.id);
  score = matchStates(match, data.innings, data.events)[0];
  assert.equal(score.runs, 1);
  assert.equal(score.batting[replacement.id].played, true);
  assert.equal(score.bowling[nextBowler.id].balls, 1);
  assert.equal(match.teams[0].squad.length, 3);
  assert.equal(data.players.length, 5);
  validateBackup(await exportBackup(w));
  db.close();
  await db.delete();
});

test('live strike swaps and settings sync without changing recorded deliveries', async () => {
  await db.delete();
  await db.open();
  const w = await createWorkspace('Live settings scorer');
  await db.syncMeta.put({
    workspaceId: w.id,
    teamId: 'live-settings-sync',
    role: 'scorer',
    revisions: {},
    conflicts: [],
  });
  const players = [];
  for (let index = 0; index < 6; index++)
    players.push(await saveRecord(w.id, 'players', { name: `Player ${index}` }));
  const teams = [];
  for (let index = 0; index < 2; index++) {
    const team = { id: uuid(), name: `Side ${index}` };
    const squad = players.slice(index * 3, index * 3 + 3);
    await saveTeam(
      w.id,
      team,
      squad.map((player) => player.id),
    );
    teams.push({ ...team, squad });
  }
  let match = await createMatch(
    w.id,
    {
      teams,
      date: '2026-11-10',
      firstBat: 0,
      rules: { overs: 20, size: 6, maxBowler: 4, freeHit: true },
    },
    { striker: players[0].id, nonStriker: players[1].id, bowler: players[3].id },
  );
  const score = () =>
    all(w.id).then(({ innings, events }) =>
      import('../lib/engine.js').then(({ matchStates }) =>
        matchStates(match, innings.filter((inning) => inning.matchId === match.id), events)[0],
      ),
    );
  const addEvent = (event) =>
    changeMatch(w.id, match.id, match.revision, {
      type: 'event',
      event: { id: uuid(), ...event },
    });

  match = await addEvent({ type: 'swapStrike' });
  let state = await score();
  assert.equal(state.striker, players[1].id);
  assert.equal(state.balls, 0);
  assert.equal(state.runs, 0);

  match = await addEvent({
    type: 'delivery',
    bat: 1,
    extra: 'none',
    extraRuns: 0,
    running: 1,
  });
  const scoreAfterBall = await score();
  match = await addEvent({ type: 'swapStrike' });
  state = await score();
  assert.notEqual(state.striker, scoreAfterBall.striker);
  match = await changeMatch(w.id, match.id, match.revision, { type: 'undo' });
  state = await score();
  assert.equal(state.striker, scoreAfterBall.striker);
  assert.equal(state.runs, scoreAfterBall.runs);
  assert.equal(state.balls, scoreAfterBall.balls);
  assert.equal(state.batting[players[1].id].runs, scoreAfterBall.batting[players[1].id].runs);
  for (let index = 1; index < 12; index++) {
    if (index === 6)
      match = await addEvent({ type: 'bowler', player: players[4].id });
    match = await addEvent({
      type: 'delivery',
      bat: 0,
      extra: 'none',
      extraRuns: 0,
      running: 0,
    });
  }
  state = await score();
  assert.equal(state.runs, 1);
  assert.equal(state.balls, 12);
  assert.equal(state.batting[players[1].id].runs, 1);

  const initialEventCount = (await all(w.id)).events.length;
  match = await changeMatch(w.id, match.id, match.revision, {
    type: 'settings',
    overs: 10,
    size: 6,
  });
  match = await changeMatch(w.id, match.id, match.revision, {
    type: 'settings',
    overs: 15,
    size: 17,
  });
  assert.equal(match.rules.overs, 15);
  assert.equal(match.rules.size, 17);
  assert.equal(match.rules.maxBowler, 4);
  assert.equal((await all(w.id)).events.length, initialEventCount);
  validateBackup(await exportBackup(w));
  match = await changeMatch(w.id, match.id, match.revision, {
    type: 'settings',
    overs: 15,
    size: 4,
  });
  assert.equal(match.rules.size, 4);
  await assert.rejects(
    changeMatch(w.id, match.id, match.revision, {
      type: 'settings',
      overs: 15,
      size: 2,
    }),
    /selected match players/,
  );
  await assert.rejects(
    changeMatch(w.id, match.id, match.revision, {
      type: 'settings',
      overs: 1,
      size: 4,
    }),
    /already recorded/,
  );
  await assert.rejects(
    changeMatch(w.id, match.id, match.revision, {
      type: 'settings',
      overs: 2,
      size: 4,
    }),
    /end the current innings/,
  );
  match = await changeMatch(w.id, match.id, match.revision, {
    type: 'settings',
    overs: 2,
    size: 4,
    confirmEndInnings: true,
  });
  state = await score();
  assert.equal(state.done, true);
  assert.equal(state.runs, 1);
  assert.equal(state.balls, 12);
  assert.equal((await all(w.id)).events.length, initialEventCount);

  const pending = await db.pendingChanges.where({ workspaceId: w.id }).toArray();
  const swap = pending.find((change) => change.table === 'events' && change.data.type === 'swapStrike');
  const pendingMatch = pending.find((change) => change.table === 'matches' && change.recordId === match.id);
  assert.ok(swap);
  assert.equal(pendingMatch.data.rules.overs, 2);

  db.close();
  await db.open();
  match = (await all(w.id)).matches.find((item) => item.id === match.id);
  state = await score();
  assert.equal(match.rules.overs, 2);
  assert.equal(state.done, true);
  assert.equal(state.balls, 12);
  db.close();
  await db.delete();
});
