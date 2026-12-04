import { test, expect } from '@playwright/test';

const session = {
  authenticated: true,
  teamId: 'CRS-123456',
  workspaceKey: 'CRS-123456',
  teamName: 'Demo Team',
  memberId: 'owner-member',
  role: 'owner',
};

async function mockAccountSession(page) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(session),
    }),
  );
  await page.route('**/api/sync/push', async (route) => {
    const changes = route.request().postDataJSON()?.changes || [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        applied: changes.map(({ table, recordId, changeId, baseRevision }) => ({
          table,
          recordId,
          changeId,
          revision: baseRevision + 1,
        })),
        rejected: [],
        pushedAt: new Date().toISOString(),
      }),
    });
  });
  await page.route('**/api/sync/pull**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ records: [], pulledAt: new Date().toISOString(), hasMore: false }),
    }),
  );
}

test('team statistics link can be created, shared, copied, reused, and revoked', async ({
  page,
  context,
}) => {
  await mockAccountSession(page);

  const token = 'A'.repeat(43);
  const shareUrl = `http://127.0.0.1:4173/share/team/${token}`;
  let active = false;
  let requestBody;
  await page.route('**/api/shares/team**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ active, shareUrl: active ? shareUrl : null }),
      });
    } else if (request.method() === 'POST') {
      requestBody = request.postDataJSON();
      active = true;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ active: true, shareUrl }),
      });
    } else if (request.method() === 'DELETE') {
      requestBody = request.postDataJSON();
      active = false;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ revoked: true }),
      });
    }
  });

  await page.goto('/app/teams/');
  await page.getByRole('button', { name: 'Add team', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Add team' });
  await editor.getByLabel('Name', { exact: true }).fill('Royal Club');
  await editor.getByRole('button', { name: 'Save team' }).click();
  await expect(page.getByText('Royal Club', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Statistics', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Royal Club statistics' })).toBeVisible();
  await page.getByRole('button', { name: 'Share Team Stats' }).click();

  const dialog = page.getByRole('dialog', { name: 'Share Team Stats' });
  await expect(dialog.getByText('Anyone with this link can view this team’s public statistics.')).toBeVisible();
  await expect(dialog.getByText('No public link is active yet.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Create Public Link' }).click();
  await expect(dialog.getByLabel('Public sharing link')).toHaveValue(shareUrl);
  expect(requestBody).toEqual({ teamId: expect.any(String) });
  await expect(dialog.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
    'href',
    `https://wa.me/?text=${encodeURIComponent(`Explore Royal Club's cricket team stats on Crease: ${shareUrl}`)}`,
  );
  const facebookUrl = new URL(
    await dialog.getByRole('link', { name: 'Facebook' }).getAttribute('href'),
  );
  expect(facebookUrl.searchParams.get('u')).toBe(shareUrl);

  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await dialog.getByRole('button', { name: 'Copy Link' }).click();
  await expect(dialog.getByRole('status')).toContainText('Link copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shareUrl);

  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }

  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Share Team Stats' }).click();
  const reopenedDialog = page.getByRole('dialog', { name: 'Share Team Stats' });
  await expect(reopenedDialog.getByLabel('Public sharing link')).toHaveValue(shareUrl);
  page.once('dialog', (confirmation) => confirmation.accept());
  await reopenedDialog.getByRole('button', { name: 'Revoke Link' }).click();
  await expect(reopenedDialog.getByRole('status')).toContainText('Public access has been turned off.');
  await expect(reopenedDialog.getByLabel('Public sharing link')).toHaveCount(0);
  expect(active).toBe(false);
  expect(requestBody).toEqual({ teamId: expect.any(String) });
});

test('live match link is available to an authorized account and sends the selected match ID', async ({
  page,
}) => {
  await mockAccountSession(page);
  const token = 'B'.repeat(43);
  const shareUrl = `http://127.0.0.1:4173/share/match/${token}`;
  let requestBody;
  await page.route('**/api/shares/match**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ active: false, shareUrl: null }),
      });
    } else {
      requestBody = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ active: true, shareUrl }),
      });
    }
  });

  await page.goto('/app/players/');
  for (const name of ['Opening batter', 'Second batter', 'Opening bowler']) {
    await page.getByRole('button', { name: 'Add player', exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Save player', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.goto('/app/teams/');
  for (const name of ['Home', 'Away']) {
    await page.getByRole('button', { name: 'Add team', exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    if (name === 'Home') {
      for (const player of ['Opening batter', 'Second batter', 'Opening bowler']) {
        await page.getByRole('checkbox', { name: player, exact: true }).check();
      }
    }
    await page.getByRole('button', { name: 'Save team', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.goto('/app/setup/?new=1');
  await page.getByRole('combobox', { name: 'Team A', exact: true }).selectOption({ label: 'Home' });
  await page.getByRole('combobox', { name: 'Team B', exact: true }).selectOption({ label: 'Away' });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Start match' }).click();

  await page.getByLabel('More actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Share Live Match' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share Live Match' });
  await dialog.getByRole('button', { name: 'Create Public Link' }).click();
  await expect(dialog.getByLabel('Public sharing link')).toHaveValue(shareUrl);
  expect(requestBody).toEqual({ matchId: expect.any(String) });
});

test('completed matches can be shared after sync with a scorecard-specific message', async ({
  page,
}) => {
  await mockAccountSession(page);
  let holdCompletedSync = true;
  await page.route('**/api/sync/push', async (route) => {
    const changes = route.request().postDataJSON()?.changes || [];
    if (
      holdCompletedSync &&
      changes.some((change) => change.table === 'matches' && change.data?.status === 'completed')
    ) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          applied: changes
            .filter((change) => !(change.table === 'matches' && change.data?.status === 'completed'))
            .map(({ table, recordId, changeId, baseRevision }) => ({
              table,
              recordId,
              changeId,
              revision: baseRevision + 1,
            })),
          rejected: [],
          pushedAt: new Date().toISOString(),
        }),
      });
      return;
    }
    await route.fallback();
  });
  const token = 'C'.repeat(43);
  const shareUrl = `http://127.0.0.1:4173/share/match/${token}`;
  const replacementShareUrl = `http://127.0.0.1:4173/share/match/${'D'.repeat(43)}`;
  let active = false;
  let activeShareUrl = null;
  let createCount = 0;
  let requestBody;
  await page.route('**/api/shares/match**', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ active, shareUrl: active ? activeShareUrl : null }),
      });
    } else if (method === 'DELETE') {
      active = false;
      activeShareUrl = null;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ revoked: true }),
      });
    } else {
      requestBody = route.request().postDataJSON();
      createCount += 1;
      active = true;
      activeShareUrl = createCount === 1 ? shareUrl : replacementShareUrl;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ active: true, shareUrl: activeShareUrl }),
      });
    }
  });

  await page.goto('/app/players/');
  for (const name of ['Home Batter One', 'Home Batter Two', 'Away Batter One', 'Away Batter Two']) {
    await page.getByRole('button', { name: 'Add player', exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Save player', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.goto('/app/teams/');
  for (const [team, players] of [
    ['Home', ['Home Batter One', 'Home Batter Two']],
    ['Away', ['Away Batter One', 'Away Batter Two']],
  ]) {
    await page.getByRole('button', { name: 'Add team', exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill(team);
    for (const player of players) {
      await page.getByRole('checkbox', { name: player, exact: true }).check();
    }
    await page.getByRole('button', { name: 'Save team', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }

  await page.goto('/app/setup/?new=1');
  await page.getByRole('combobox', { name: 'Team A', exact: true }).selectOption({ label: 'Home' });
  await page.getByRole('combobox', { name: 'Team B', exact: true }).selectOption({ label: 'Away' });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Overs per innings').fill('1');
  await page.getByLabel('Players per team').fill('2');
  await page.getByLabel('Maximum overs per bowler').fill('1');
  await page.getByRole('button', { name: /Start match/ }).click();

  await page.getByLabel('More actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Share Live Match' }).click();
  const liveDialog = page.getByRole('dialog', { name: 'Share Live Match' });
  await liveDialog.getByRole('button', { name: 'Create Public Link' }).click();
  await expect(liveDialog.getByLabel('Public sharing link')).toHaveValue(shareUrl);
  await page.getByRole('button', { name: 'Close' }).click();

  async function selectPlayer(label, name, confirmLabel) {
    await page.getByLabel(label).selectOption({ label: name });
    await page.getByRole('button', { name: confirmLabel }).click();
  }
  async function bowlOutCurrentInnings() {
    await page.getByRole('button', { name: 'W', exact: true }).click();
    await page.getByRole('button', { name: 'Record wicket', exact: true }).click();
  }

  await selectPlayer('Select striker', 'Home Batter One', 'Confirm Striker');
  await selectPlayer('Select non-striker', 'Home Batter Two', 'Confirm Non-striker');
  await selectPlayer('Select opening bowler', 'Away Batter One', 'Confirm Bowler');
  await bowlOutCurrentInnings();
  await page.getByRole('button', { name: 'Set up the chase' }).click();
  await page.getByRole('button', { name: 'Start second innings' }).click();
  await selectPlayer('Select striker', 'Away Batter One', 'Confirm Striker');
  await selectPlayer('Select non-striker', 'Away Batter Two', 'Confirm Non-striker');
  await selectPlayer('Select opening bowler', 'Home Batter One', 'Confirm Bowler');
  await bowlOutCurrentInnings();
  await page.getByRole('button', { name: 'Finalize match' }).click();
  await page.getByRole('button', { name: 'Confirm finalization' }).click();

  await page.getByRole('button', { name: 'Share Match', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share Match' });
  await expect(dialog.getByText(/This match has unsynced changes/)).toBeVisible();
  await expect(dialog.getByText(/active link reflects the last synced scorecard/)).toBeVisible();
  await expect(dialog.getByLabel('Public sharing link')).toHaveCount(0);
  holdCompletedSync = false;
  await expect(dialog.getByLabel('Public sharing link')).toHaveValue(shareUrl);
  expect(createCount).toBe(1);
  page.once('dialog', (confirmation) => confirmation.accept());
  await dialog.getByRole('button', { name: 'Revoke Link' }).click();
  await expect(dialog.getByRole('status')).toContainText('Public access has been turned off.');
  const createButton = dialog.getByRole('button', { name: 'Create Public Link' });
  await expect(createButton).toBeEnabled();
  await createButton.click();
  await expect(dialog.getByLabel('Public sharing link')).toHaveValue(replacementShareUrl);
  expect(createCount).toBe(2);
  expect(requestBody).toEqual({ matchId: expect.any(String) });
  await expect(dialog.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
    'href',
    `https://wa.me/?text=${encodeURIComponent(
      `Check out our match on Crease: Home vs Away. View the complete scorecard: ${replacementShareUrl}`,
    )}`,
  );
});

test('invalid public share links fail closed without requesting sign-in', async ({ page }) => {
  for (const path of ['/share/match/not-a-token', '/share/team/not-a-token']) {
    const response = await page.goto(path);
    expect(response.status()).toBe(404);
    await expect(page).not.toHaveURL(/\/account\/login/);
  }
});
