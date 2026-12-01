import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectMatchStates,
  matchStates,
  replay,
  overs,
  rate,
  career,
  result,
  validateSetup,
} from '../lib/engine.js';
import { appendedScoringEventError } from '../backend/scoringHistory.js';
const match = {
  firstBat: 0,
  rules: { overs: 3, size: 3, maxBowler: 2, freeHit: true },
  teams: [
    { name: 'A', squad: ['a', 'b', 'c'].map((id) => ({ id, name: id })) },
    { name: 'B', squad: ['x', 'y', 'z'].map((id) => ({ id, name: id })) },
  ],
};
const inn = { number: 1, striker: 'a', nonStriker: 'b', bowler: 'x' };
const ball = (props = {}) => ({
  type: 'delivery',
  bat: 0,
  extra: 'none',
  extraRuns: 0,
  running: 0,
  ...props,
});
test('15 legal balls are 2.3, raw aggregate rates retain correct denominators', () => {
  assert.equal(overs(15), '2.3');
  assert.equal(rate(80, 1), '80.00');
  assert.equal(rate(80, 55, 100), '145.45');
  assert.equal(rate(0, 0), '—');
});
test('five runs count as running, not a boundary, and rotate the strike', () => {
  const s = replay(match, inn, [ball({ bat: 5, running: 5 })]);
  assert.equal(s.runs, 5);
  assert.equal(s.batting.a.runs, 5);
  assert.equal(s.batting.a.fours, 0);
  assert.equal(s.batting.a.sixes, 0);
  assert.equal(s.balls, 1);
  assert.equal(s.striker, 'b');
});
test('manual strike swap changes the next striker without adding a delivery or score', () => {
  const before = replay(match, inn, []);
  const swapped = replay(match, inn, [{ type: 'swapStrike' }]);
  assert.equal(swapped.striker, 'b');
  assert.equal(swapped.nonStriker, 'a');
  assert.equal(swapped.runs, before.runs);
  assert.equal(swapped.balls, before.balls);
  assert.deepEqual(swapped.batting, before.batting);
  assert.equal(swapped.deliveries.length, before.deliveries.length);

  const rotated = replay(match, inn, [
    { type: 'swapStrike' },
    ball({ bat: 1, running: 1 }),
  ]);
  assert.equal(rotated.striker, 'a');
  assert.equal(rotated.nonStriker, 'b');
  assert.equal(rotated.batting.b.runs, 1);
});
test('manual strike swap requires two batters at the crease', () => {
  assert.throws(
    () => replay(match, { ...inn, nonStriker: '' }, [{ type: 'swapStrike' }]),
    /Both batters/,
  );
});
test('configured player counts determine innings wickets from five through seventeen players', () => {
  for (const size of [5, 8, 11, 15, 17]) {
    const side = (prefix) =>
      Array.from({ length: size }, (_, index) => ({
        id: `${prefix}${index}`,
        name: `${prefix}${index}`,
      }));
    const customMatch = {
      firstBat: 0,
      date: '2026-11-10',
      rules: { overs: 5, size, maxBowler: 1, freeHit: true },
      teams: [
        { id: `home${size}`, name: 'Home', squad: side(`h${size}-`) },
        { id: `away${size}`, name: 'Away', squad: side(`a${size}-`) },
      ],
    };
    validateSetup(customMatch);
    const events = [];
    const opening = {
      number: 1,
      striker: `h${size}-0`,
      nonStriker: `h${size}-1`,
      bowler: `a${size}-0`,
    };
    for (let wicket = 0; wicket < size - 1; wicket++) {
      let current = replay(customMatch, opening, events);
      if (current.needBowler) {
        events.push({
          type: 'bowler',
          player: `a${size}-${Math.floor(current.balls / 6)}`,
        });
        current = replay(customMatch, opening, events);
      }
      const dismissed = current.striker;
      events.push(ball({ wicket: { kind: 'bowled', player: dismissed } }));
      if (wicket < size - 2)
        events.push({ type: 'batter', player: `h${size}-${wicket + 2}` });
    }
    const score = replay(customMatch, opening, events);
    assert.equal(score.wickets, size - 1);
    assert.equal(score.done, true);
    assert.equal(Object.keys(score.batting).length, size);
  }
});
test('wide/no-ball separate batter balls and legal deliveries; running excludes penalties', () => {
  const s = replay(match, inn, [
    ball({ extra: 'wide' }),
    ball({ extra: 'noBall', bat: 1, running: 1 }),
  ]);
  assert.equal(s.runs, 3);
  assert.equal(s.balls, 0);
  assert.equal(s.batting.a.balls, 1);
  assert.equal(s.batting.a.runs, 1);
  assert.equal(s.striker, 'b');
  assert.equal(s.bowling.x.runs, 3);
  assert.equal(s.freeHit, true);
});
test('byes/leg-byes and no-ball byes exclude bowler runs', () => {
  const s = replay(match, inn, [
    ball({ extra: 'bye', extraRuns: 2, running: 2 }),
    ball({ extra: 'legBye', extraRuns: 1, running: 1 }),
    ball({ extra: 'noBallBye', extraRuns: 2, running: 2 }),
  ]);
  assert.equal(s.runs, 6);
  assert.equal(s.bowling.x.runs, 1);
  assert.equal(s.balls, 2);
  assert.equal(s.extras.bye, 4);
  assert.equal(s.extras.legBye, 1);
});
test('dot balls are deliveries with no runs charged to the bowler', () => {
  const s = replay(match, inn, [
    ball({ extra: 'bye', extraRuns: 1, running: 1 }),
    ball({ extra: 'wide' }),
    ball(),
  ]);
  assert.equal(s.bowling.x.dots, 2);
  assert.deepEqual(
    s.deliveries.map((delivery) => delivery.chargedBowlerRuns),
    [0, 1, 0],
  );
});
test('free-hit survives wide, forbids caught and expires on legal delivery', () => {
  const start = [ball({ extra: 'noBall' }), ball({ extra: 'wide' })];
  assert.throws(
    () => replay(match, inn, [...start, ball({ wicket: { kind: 'caught', player: 'a' } })]),
    /free hit/,
  );
  assert.equal(replay(match, inn, [...start, ball()]).freeHit, false);
});
test('run out credits no bowler wicket and explicitly sets survivor end', () => {
  const s = replay(match, inn, [
    ball({ wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' } }),
  ]);
  assert.equal(s.wickets, 1);
  assert.equal(s.bowling.x.wickets, 0);
  assert.equal(s.nonStriker, 'a');
  assert.equal(s.needBatter, 'striker');
});
test('run-out completed runs of zero, one, and two are replayed once and rotate strike', () => {
  const runOut = (completedRuns) =>
    replay(match, inn, [
      ball({
        completedRuns,
        wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' },
      }),
    ]);

  const zero = runOut(0);
  assert.equal(zero.runs, 0);
  assert.equal(zero.batting.a.runs, 0);
  assert.equal(zero.bowling.x.wickets, 0);

  const one = runOut(1);
  assert.equal(one.runs, 1);
  assert.equal(one.batting.a.runs, 1);
  assert.equal(one.striker, null);
  assert.equal(one.nonStriker, 'a');
  assert.equal(one.needBatter, 'striker');
  assert.equal(one.bowling.x.wickets, 0);

  const two = runOut(2);
  assert.equal(two.runs, 2);
  assert.equal(two.batting.a.runs, 2);
  assert.equal(two.bowling.x.wickets, 0);
});
test('run-out entered runs do not double count runs already selected', () => {
  const alreadySelected = replay(match, inn, [
    ball({
      bat: 1,
      running: 1,
      completedRuns: 1,
      wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' },
    }),
  ]);
  assert.equal(alreadySelected.runs, 1);
  assert.equal(alreadySelected.batting.a.runs, 1);

  const oneMoreCompleted = replay(match, inn, [
    ball({
      bat: 1,
      running: 1,
      completedRuns: 2,
      wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' },
    }),
  ]);
  assert.equal(oneMoreCompleted.runs, 2);
  assert.equal(oneMoreCompleted.batting.a.runs, 2);
});
test('run-out completed runs follow delivery-type credits without changing extras rules', () => {
  const wide = replay(match, inn, [
    ball({
      extra: 'wide',
      extraRuns: 1,
      running: 1,
      completedRuns: 2,
      wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' },
    }),
  ]);
  assert.equal(wide.runs, 3);
  assert.equal(wide.extras.wide, 3);
  assert.equal(wide.batting.a.runs, 0);
  assert.equal(wide.bowling.x.runs, 3);
  assert.equal(wide.balls, 0);
  assert.equal(wide.bowling.x.wickets, 0);

  const noBall = replay(match, inn, [
    ball({
      extra: 'noBall',
      bat: 1,
      running: 1,
      completedRuns: 2,
      wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' },
    }),
  ]);
  assert.equal(noBall.runs, 3);
  assert.equal(noBall.batting.a.runs, 2);
  assert.equal(noBall.bowling.x.runs, 3);
  assert.equal(noBall.balls, 0);
  assert.equal(noBall.freeHit, true);

  const bye = replay(match, inn, [
    ball({
      extra: 'bye',
      extraRuns: 1,
      running: 1,
      completedRuns: 2,
      wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' },
    }),
  ]);
  assert.equal(bye.runs, 2);
  assert.equal(bye.extras.bye, 2);
  assert.equal(bye.batting.a.runs, 0);
  assert.equal(bye.bowling.x.runs, 0);
  assert.equal(bye.balls, 1);

  const noBallLegBye = replay(match, inn, [
    ball({
      extra: 'noBallLegBye',
      extraRuns: 1,
      running: 1,
      completedRuns: 2,
      wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' },
    }),
  ]);
  assert.equal(noBallLegBye.runs, 3);
  assert.equal(noBallLegBye.extras.noBall, 1);
  assert.equal(noBallLegBye.extras.legBye, 2);
  assert.equal(noBallLegBye.bowling.x.runs, 1);
  assert.equal(noBallLegBye.balls, 0);
});
test('historical run-out events without completedRuns retain their original score', () => {
  const oldEvent = replay(match, inn, [
    ball({
      bat: 1,
      running: 1,
      wicket: { kind: 'run out', player: 'b', survivorEnd: 'nonStriker' },
    }),
  ]);
  assert.equal(oldEvent.runs, 1);
  assert.equal(oldEvent.batting.a.runs, 1);
});
test('caught on sixth delivery: new batter at non-striker end, new bowler mandatory', () => {
  const es = [
    ...Array.from({ length: 5 }, () => ball()),
    ball({ wicket: { kind: 'caught', player: 'a' } }),
  ];
  const s = replay(match, inn, es);
  assert.equal(s.striker, 'b');
  assert.equal(s.needBatter, 'nonStriker');
  assert.equal(s.needBowler, true);
  assert.throws(
    () =>
      replay(match, inn, [...es, { type: 'batter', player: 'c' }, { type: 'bowler', player: 'x' }]),
    /different bowler/,
  );
});
test('over maiden and running at sixth ball swap ends correctly', () => {
  const s = replay(match, inn, [
    ...Array.from({ length: 5 }, () => ball()),
    ball({ extra: 'bye', extraRuns: 1, running: 1 }),
  ]);
  assert.equal(s.bowling.x.maidens, 1);
  assert.equal(s.striker, 'a');
});
test('bowler limits enforced', () => {
  const m = { ...match, rules: { ...match.rules, maxBowler: 1 } };
  const six = () => Array.from({ length: 6 }, () => ball());
  assert.throws(
    () =>
      replay(m, inn, [
        ...six(),
        { type: 'bowler', player: 'y' },
        ...six(),
        { type: 'bowler', player: 'x' },
      ]),
    /Maximum/,
  );
});
test('all out, target and result margins', () => {
  const s = replay(match, inn, [
    ball({ wicket: { kind: 'bowled', player: 'a' } }),
    { type: 'batter', player: 'c' },
    ball({ wicket: { kind: 'lbw', player: 'c' } }),
  ]);
  assert.equal(s.done, true);
  assert.equal(s.wickets, 2);
  const chase = replay(
    match,
    { number: 2, striker: 'x', nonStriker: 'y', bowler: 'a' },
    [ball({ bat: 4, boundary: true })],
    3,
  );
  assert.equal(result(match, [{ runs: 2 }, chase]), 'B won by 2 wickets');
  assert.equal(result(match, [{ runs: 4 }, { runs: 4, done: true }]), 'Match tied');
  assert.equal(result(match, [{ runs: 5 }, { runs: 4, done: true }]), 'A won by 1 run');
});
test('winning wide precedes attempted dismissal', () => {
  const s = replay(
    match,
    inn,
    [ball({ extra: 'wide', wicket: { kind: 'stumped', player: 'a' } })],
    1,
  );
  assert.equal(s.wickets, 0);
  assert.equal(s.done, true);
});
test('undo via replay restores innings end, strike and free hit', () => {
  const es = Array.from({ length: 6 }, () => ball());
  const m = { ...match, rules: { ...match.rules, overs: 1 } };
  assert.equal(replay(m, inn, es).done, true);
  const s = replay(m, inn, es.slice(0, -1));
  assert.equal(s.done, false);
  assert.equal(s.needBowler, false);
  assert.equal(s.balls, 5);
});
test('history replay enforces delivery completion and chronological innings transition', () => {
  const oneOver = { ...match, id: 'history-match', rules: { ...match.rules, overs: 1 } };
  const firstInnings = { ...inn, id: 'history-innings-1', matchId: oneOver.id, number: 1 };
  const openingEvents = Array.from({ length: 6 }, (_, index) => ({
    ...ball(),
    id: `event-${index + 1}`,
    matchId: oneOver.id,
    inningsId: firstInnings.id,
    seq: index + 1,
  }));
  const completeFirst = matchStates(oneOver, [firstInnings], [...openingEvents].reverse());
  assert.equal(completeFirst[0].done, true);
  assert.throws(
    () =>
      matchStates(oneOver, [firstInnings], [
        ...openingEvents,
        {
          ...ball(),
          id: 'after-completion',
          matchId: oneOver.id,
          inningsId: firstInnings.id,
          seq: 7,
        },
      ]),
    /Delivery follows a completed innings/,
  );

  const chase = {
    id: 'history-innings-2',
    matchId: oneOver.id,
    number: 2,
    striker: 'x',
    nonStriker: 'y',
    bowler: 'a',
  };
  const chaseEvent = {
    ...ball({ bat: 1, running: 1 }),
    id: 'chase-event',
    matchId: oneOver.id,
    inningsId: chase.id,
    seq: 7,
  };
  assert.equal(matchStates(oneOver, [firstInnings, chase], [...openingEvents, chaseEvent]).length, 2);
  assert.throws(
    () =>
      matchStates(oneOver, [firstInnings, chase], [
        ...openingEvents,
        { ...chaseEvent, seq: 5 },
      ]),
    /sequence|innings order/i,
  );
});
test('match replay rejects different events with the same sequence across innings', () => {
  const oneOver = { ...match, id: 'duplicate-sequence-match', rules: { ...match.rules, overs: 1 } };
  const firstInnings = { ...inn, id: 'duplicate-sequence-innings-1', matchId: oneOver.id, number: 1 };
  const secondInnings = {
    id: 'duplicate-sequence-innings-2',
    matchId: oneOver.id,
    number: 2,
    striker: 'x',
    nonStriker: 'y',
    bowler: 'a',
  };
  const firstEvents = Array.from({ length: 6 }, (_, index) => ({
    ...ball(),
    id: `duplicate-sequence-first-${index}`,
    matchId: oneOver.id,
    inningsId: firstInnings.id,
    seq: index + 1,
  }));
  const secondEvent = {
    ...ball({ bat: 1, running: 1 }),
    id: 'different-event-same-sequence',
    matchId: oneOver.id,
    inningsId: secondInnings.id,
    seq: 6,
  };

  assert.throws(
    () => matchStates(oneOver, [firstInnings, secondInnings], [...firstEvents, secondEvent]),
    /Duplicate event sequence/,
  );
  assert.equal(
    matchStates(oneOver, [firstInnings, secondInnings], [
      ...firstEvents,
      { ...secondEvent, seq: 7 },
    ]).length,
    2,
  );
});
test('sync rejects a candidate event that would follow an already completed innings', () => {
  const oneOver = { ...match, id: 'sync-history-match', rules: { ...match.rules, overs: 1 } };
  const inning = { ...inn, id: 'sync-history-innings', matchId: oneOver.id, number: 1 };
  const existingEvents = Array.from({ length: 6 }, (_, index) => ({
    ...ball(),
    id: `existing-${index}`,
    matchId: oneOver.id,
    inningsId: inning.id,
    seq: index + 1,
  }));
  assert.match(
    appendedScoringEventError(oneOver, [inning], existingEvents, {
      ...ball(),
      id: 'new-event',
      matchId: oneOver.id,
      inningsId: inning.id,
      seq: 7,
    }),
    /Delivery follows a completed innings/,
  );
  assert.equal(
    appendedScoringEventError(oneOver, [inning], existingEvents, {
      ...ball(),
      id: 'duplicate-sequence',
      matchId: oneOver.id,
      inningsId: inning.id,
      seq: 6,
    })?.includes('Duplicate event sequence'),
    true,
  );
});
test('career combines totals and excludes reopened matches', () => {
  const m1 = { ...match, id: 'm1', status: 'completed' },
    m2 = { ...match, id: 'm2', status: 'completed' };
  const innings = [
    { ...inn, id: 'i1', matchId: 'm1' },
    { ...inn, id: 'i2', matchId: 'm2' },
  ];
  const events = [20, 60].flatMap((n, i) =>
    Array.from({ length: n / 4 }, (_, seq) => ({
      ...ball({ bat: 4, boundary: true }),
      matchId: `m${i + 1}`,
      inningsId: `i${i + 1}`,
      seq: seq + 1,
    })),
  );
  const first = events.filter((e) => e.matchId === 'm1');
  first.push({
    ...ball({ wicket: { kind: 'bowled', player: 'a' } }),
    matchId: 'm1',
    inningsId: 'i1',
    seq: 6,
  });
  // Keep innings below over breaks for this aggregate fixture by using no-balls and disabling free hits.
  const adjusted = [...first, ...events.filter((e) => e.matchId === 'm2')].map((e) =>
    e.wicket ? e : { ...e, extra: 'noBall' },
  );
  const matches = [m1, m2].map((m) => ({ ...m, rules: { ...m.rules, freeHit: false } }));
  const stats = career('a', matches, innings, adjusted);
  assert.equal(stats.runs, 80);
  assert.equal(stats.average, '80.00');
  assert.equal(stats.notOuts, 1);
  assert.equal(stats.fifties, 1);
  matches[1].status = 'live';
  assert.equal(career('a', matches, innings, adjusted).runs, 20);
});
test('career exposes batting dismissal details and bowling figures', () => {
  const completedMatch = { ...match, id: 'runout-career', status: 'completed' };
  const careerInnings = [{ ...inn, id: 'runout-innings', matchId: completedMatch.id }];
  const events = [
    {
      ...ball({
        wicket: { kind: 'run out', player: 'a', survivorEnd: 'nonStriker' },
      }),
      id: 'runout-event',
      matchId: completedMatch.id,
      inningsId: careerInnings[0].id,
      seq: 1,
    },
  ];

  const stats = career('a', [completedMatch], careerInnings, events);
  const bowlingStats = career('x', [completedMatch], careerInnings, events);

  assert.equal(stats.dismissals, 1);
  assert.equal(stats.battingDots, 1);
  assert.equal(stats.runOuts, 1);
  assert.equal(stats.notOuts, 0);
  assert.equal(stats.highest, 0);
  assert.equal(bowlingStats.bowlingInnings, 1);
  assert.equal(bowlingStats.dots, 1);
  assert.equal(bowlingStats.wickets, 0);
  assert.equal(bowlingStats.threeWickets, 0);
  assert.equal(bowlingStats.fourWickets, 0);
  assert.equal(bowlingStats.fiveWickets, 0);
});
