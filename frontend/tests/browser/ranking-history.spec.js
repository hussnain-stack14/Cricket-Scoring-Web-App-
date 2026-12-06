import { test, expect } from '@playwright/test';

const TEST_VIEWPORTS = [320, 375, 390, 430, 768, 1024, 1280, 1440];

function completedPullRecords(teamId) {
  const players = [
    { id: 'p-bat-12', name: 'Amina Twelve' },
    { id: 'p-bat-0', name: 'Bilal Zero' },
    { id: 'p-bowl-1', name: 'Chaudhry One' },
    { id: 'p-invalid', name: 'Danish Invalid' },
  ];
  const teams = [
    { id: 'club-a', name: 'Club A', squad: players.slice(0, 2) },
    { id: 'club-b', name: 'Club B', squad: players.slice(2) },
  ];
  const records = [];
  const pushRecord = (table, data) => {
    records.push({
      teamId,
      table,
      recordId: data.id,
      data,
      revision: 1,
      lastChangeId: `chg-${table}-${data.id}`,
      deletedAt: null,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });
  };
  for (const player of players) pushRecord('players', player);
  for (const team of teams) pushRecord('teams', team);

  for (let matchNumber = 0; matchNumber < 4; matchNumber++) {
    const matchId = `match-${matchNumber}`;
    pushRecord('matches', {
      id: matchId,
      status: 'completed',
      date: '2026-12-05',
      firstBat: 0,
      rules: { overs: 4, size: 2, maxBowler: 4, freeHit: true },
      teams,
    });
    let sequence = 0;
    for (const [index, battingTeam] of [teams[0], teams[1]].entries()) {
      const fieldingTeam = teams[1 - index];
      const inningId = `${matchId}-innings-${index + 1}`;
      pushRecord('innings', {
        id: inningId,
        matchId,
        number: index + 1,
        striker: battingTeam.squad[0].id,
        nonStriker: battingTeam.squad[1].id,
        bowler: fieldingTeam.squad[0].id,
      });
      for (let ball = 0; ball < 24; ball++) {
        pushRecord('events', {
          id: `${matchId}-event-${++sequence}`,
          matchId,
          inningsId: inningId,
          seq: sequence,
          type: 'delivery',
          bat: ball === 0 && index === 0 ? 4 : 0,
          extra: 'none',
          extraRuns: 0,
          running: 0,
        });
        if ((ball + 1) % 6 === 0 && ball < 23) {
          pushRecord('events', {
            id: `${matchId}-event-${++sequence}`,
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
  return records;
}

test('player profile shows redesigned No.1 Ranking Record across Batting, Bowling, All-rounder and responsive widths', async ({
  page,
}) => {
  let history = { scope: 'team', trackingStart: null, totalDays: 0, legacy: [] };
  await page.route('**/api/ranking-history**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(history),
    }),
  );

  await page.goto('/app/');
  await page.getByLabel('Your scorer name').fill('Ranking history tester');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.goto('/app/players/');
  await page.getByRole('button', { name: 'Add player', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Legacy Player');
  await page.getByRole('button', { name: 'Save player', exact: true }).click();
  const emptyHistoryResponse = page.waitForResponse((response) =>
    response.url().includes('/api/ranking-history'),
  );
  await page.getByRole('link', { name: 'Legacy Player', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Legacy Player', exact: true })).toBeVisible();
  await emptyHistoryResponse;

  const recordSection = page.locator('.no1-record');
  await expect(recordSection).toHaveCount(0);

  history = {
    scope: 'team',
    trackingStart: '2026-11-01',
    totalDays: 5,
    legacy: [
      {
        category: 'Batters',
        totalDays: 12,
        currentStreak: 5,
        firstDate: '2026-11-29',
        monthlyHistory: [
          { month: '2026-11', days: 9 },
          { month: '2026-12', days: 3 },
        ],
      },
      {
        category: 'Bowlers',
        totalDays: 1,
        currentStreak: 1,
        firstDate: '2026-11-30',
        monthlyHistory: [{ month: '2026-11', days: 1 }],
      },
      {
        category: 'All-Rounders',
        totalDays: 0,
        currentStreak: 0,
        firstDate: null,
        monthlyHistory: [],
      },
    ],
  };
  await page.reload();
  await expect(recordSection).toBeVisible();
  await expect(recordSection.getByRole('heading', { name: 'No.1 Ranking Record' })).toBeVisible();
  await expect(
    recordSection.getByText('Private team rankings · tracking since 01 Nov 2026'),
  ).toBeVisible();

  await expect(recordSection.locator('.no1-record-card')).toHaveCount(3);
  const battingCard = recordSection.locator('.no1-record-card[data-category="Batters"]');
  const bowlingCard = recordSection.locator('.no1-record-card[data-category="Bowlers"]');
  const allRounderCard = recordSection.locator('.no1-record-card[data-category="All-Rounders"]');

  await expect(battingCard.locator('.no1-record-category')).toContainText('Batting');
  await expect(battingCard.locator('.no1-record-metric strong')).toHaveText('12 days');
  await expect(battingCard.locator('.no1-record-metric span')).toHaveText('Total at No.1');
  await expect(battingCard.locator('.no1-record-details dd').nth(0)).toHaveText('5 days');
  await expect(battingCard.locator('.no1-record-details dd').nth(1)).toHaveText('29 Nov 2026');
  await expect(battingCard.getByText('12 days')).toHaveCount(1);

  await expect(bowlingCard.locator('.no1-record-category')).toContainText('Bowling');
  await expect(bowlingCard.locator('.no1-record-metric strong')).toHaveText('1 day');
  await expect(bowlingCard.locator('.no1-record-details dd').nth(0)).toHaveText('1 day');
  await expect(bowlingCard.locator('.no1-record-details dd').nth(1)).toHaveText('30 Nov 2026');

  await expect(allRounderCard.locator('.no1-record-category')).toContainText('All-rounder');
  await expect(allRounderCard.locator('.no1-record-metric strong')).toHaveText('0 days');
  await expect(allRounderCard.locator('.no1-record-metric span')).toHaveText('Not ranked yet');
  await expect(allRounderCard.locator('.no1-record-details')).toHaveCount(0);

  await recordSection.locator('.no1-record-months summary').click();
  await expect(recordSection.locator('.no1-record-months')).toContainText('November 2026');
  await expect(recordSection.locator('.no1-record-months')).toContainText('9 days');
  await expect(recordSection.locator('.no1-record-months')).toContainText('December 2026');

  for (const width of TEST_VIEWPORTS) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const tops = await recordSection
      .locator('.no1-record-card')
      .evaluateAll((cards) => cards.map((card) => Math.round(card.getBoundingClientRect().top)));
    if (width >= 768) {
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(2);
    } else {
      expect(tops[1]).toBeGreaterThan(tops[0]);
      expect(tops[2]).toBeGreaterThan(tops[1]);
    }
  }

  history = { scope: 'team', trackingStart: null, totalDays: 0, legacy: [] };
  await page.reload();
  await expect(recordSection).toHaveCount(0);
});

test('ranking cards display No.1 duration for Batters, Bowlers, and All-Rounders across viewports and hide 0/missing/invalid counts', async ({
  page,
}) => {
  const teamId = 'CRS-RANK01';
  const records = completedPullRecords(teamId);
  let pulled = false;

  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        authenticated: true,
        teamId,
        workspaceKey: teamId,
        teamName: 'Ranking Club',
        memberId: 'owner-1',
        role: 'owner',
      }),
    }),
  );
  await page.route('**/api/sync/push', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ applied: [], rejected: [], pushedAt: new Date().toISOString() }),
    }),
  );
  await page.route('**/api/sync/pull**', (route) => {
    const body = pulled
      ? { records: [], pulledAt: '2026-12-05T00:00:01.000Z', hasMore: false }
      : { records, pulledAt: '2026-12-05T00:00:00.000Z', hasMore: false };
    pulled = true;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
  await page.route('**/api/ranking-history?leaders=1', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        scope: 'team',
        trackingStart: '2026-11-20',
        leaders: {},
        no1Days: {
          'p-bat-12': {
            battingPerformance: 12,
            bowlingPerformance: 0,
            allRounderRating: 1,
          },
          'p-bat-0': {
            battingPerformance: 0,
            bowlingPerformance: 0,
            allRounderRating: 0,
          },
          'p-bowl-1': {
            battingPerformance: 0,
            bowlingPerformance: 1,
            allRounderRating: 0,
          },
          'p-invalid': {
            battingPerformance: -2,
            bowlingPerformance: '5',
            allRounderRating: null,
          },
        },
      }),
    }),
  );

  await page.goto('/app/statistics/');
  const battersPanel = page.getByLabel('Batters rankings');
  await expect(battersPanel.locator('.ranking-card')).toHaveCount(4);

  const aminaBatterCard = battersPanel.locator('.ranking-card').filter({ hasText: 'Amina Twelve' });
  await expect(aminaBatterCard.getByText('12 days as No.1')).toBeVisible();
  await expect(
    battersPanel.locator('.ranking-card').filter({ hasText: 'Bilal Zero' }).locator('.ranking-current-no1'),
  ).toHaveCount(0);
  await expect(
    battersPanel.locator('.ranking-card').filter({ hasText: 'Danish Invalid' }).locator('.ranking-current-no1'),
  ).toHaveCount(0);

  for (const width of TEST_VIEWPORTS) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const fitsHeader = await aminaBatterCard.evaluate((card) => {
      const header = card.querySelector('.ranking-card-header').getBoundingClientRect();
      const player = card.querySelector('.ranking-card-player').getBoundingClientRect();
      const primary = card.querySelector('.ranking-card-primary').getBoundingClientRect();
      const pill = card.querySelector('.ranking-current-no1').getBoundingClientRect();
      const pillCenter = (pill.left + pill.right) / 2;
      const headerCenter = (header.left + header.right) / 2;
      const onSingleRow = card.getBoundingClientRect().width > 390;
      return {
        noOverlap: player.right <= primary.left + 1 && (!onSingleRow || (player.right <= pill.left + 1 && pill.right <= primary.left + 1)),
        withinHeader: pill.left >= header.left - 1 && pill.right <= header.right + 1,
        centered: onSingleRow ? pillCenter > player.right && pillCenter < primary.left : Math.abs(pillCenter - headerCenter) <= 2,
        playerRight: Math.round(player.right),
        primaryLeft: Math.round(primary.left),
      };
    });
    expect(fitsHeader, `viewport ${width}`).toMatchObject({ noOverlap: true, withinHeader: true, centered: true });
  }

  await page.getByRole('tab', { name: 'Bowlers', exact: true }).click();
  const bowlersPanel = page.getByLabel('Bowlers rankings');
  await expect(
    bowlersPanel.locator('.ranking-card').filter({ hasText: 'Chaudhry One' }).getByText('1 day as No.1'),
  ).toBeVisible();
  await expect(
    bowlersPanel.locator('.ranking-card').filter({ hasText: 'Amina Twelve' }).locator('.ranking-current-no1'),
  ).toHaveCount(0);
  await expect(
    bowlersPanel.locator('.ranking-card').filter({ hasText: 'Danish Invalid' }).locator('.ranking-current-no1'),
  ).toHaveCount(0);

  await page.getByRole('tab', { name: 'All-Rounders', exact: true }).click();
  const allRoundersPanel = page.getByLabel('All-Rounders rankings');
  await expect(
    allRoundersPanel.locator('.ranking-card').filter({ hasText: 'Amina Twelve' }).getByText('1 day as No.1'),
  ).toBeVisible();
  await expect(
    allRoundersPanel.locator('.ranking-card').filter({ hasText: 'Bilal Zero' }).locator('.ranking-current-no1'),
  ).toHaveCount(0);
  await expect(page.getByText('0 days as No.1')).toHaveCount(0);
  await expect(page.getByText(/unavailable/i)).toHaveCount(0);
});
