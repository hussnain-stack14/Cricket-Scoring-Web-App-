import { test, expect } from '@playwright/test';

test('player profile shows private No. 1 totals, streak, first date, and monthly history', async ({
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

  const legacy = page.locator('.no1-legacy');
  await expect(legacy).toHaveCount(0);
  history = {
    scope: 'team',
    trackingStart: '2026-11-01',
    totalDays: 5,
    legacy: [
      {
        category: 'Batters',
        totalDays: 5,
        currentStreak: 2,
        firstDate: '2026-11-29',
        monthlyHistory: [
          { month: '2026-11', days: 2 },
          { month: '2026-12', days: 3 },
        ],
      },
      {
        category: 'Bowlers',
        totalDays: 3,
        currentStreak: 1,
        firstDate: '2026-11-30',
        monthlyHistory: [{ month: '2026-11', days: 3 }],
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
  await expect(legacy).toBeVisible();
  await expect(legacy.getByText('5 Days at No. 1')).toBeVisible();
  await expect(legacy.getByText('Private team rankings · tracking since 2026-11-01')).toBeVisible();
  const batterCard = legacy.locator('.no1-legacy-card').filter({ hasText: 'Batters' });
  await expect(legacy.locator('.no1-legacy-card')).toHaveCount(2);
  await expect(batterCard.locator('> strong')).toHaveText('5');
  await expect(batterCard.locator('dl dd').first()).toHaveText('2 days');
  await expect(batterCard.getByText('2026-11-29')).toBeVisible();
  await batterCard.getByText('Monthly history').click();
  await expect(batterCard.locator('.no1-legacy-months li').nth(0)).toContainText('November 2026');
  await expect(batterCard.locator('.no1-legacy-months li').nth(1)).toContainText('December 2026');

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }

  history = { scope: 'team', trackingStart: null, totalDays: 0, legacy: [] };
  await page.reload();
  await expect(legacy).toHaveCount(0);
});
