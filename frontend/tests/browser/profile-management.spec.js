import { test, expect } from '@playwright/test';

async function imageFile(page, color, name = 'profile.png') {
  const dataUrl = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const context = canvas.getContext('2d');
    context.fillStyle = fill;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  }, color);
  return {
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
  };
}

test('player directory filters and cards stay aligned across viewport sizes', async ({ page }) => {
  await page.goto('/app/');
  await page.getByLabel('Your scorer name').fill('Directory layout');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.goto('/app/players/');

  for (const [name, role] of [
    ['Zara Batter', 'Batter'],
    ['Aaron Bowler', 'Bowler'],
  ]) {
    await page.getByRole('button', { name: 'Add player', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    await dialog.getByRole('combobox', { name: 'Role', exact: true }).selectOption({ label: role });
    await dialog.getByRole('button', { name: 'Save player', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }

  const playerNames = page.locator('.players-directory .person-row .name-link');
  await expect(playerNames).toHaveText(['Aaron Bowler', 'Zara Batter']);
  await page.getByLabel('Sort by').selectOption({ label: 'Role' });
  await expect(playerNames).toHaveText(['Zara Batter', 'Aaron Bowler']);
  await page.getByLabel('Role filter').selectOption({ label: 'Bowler' });
  await expect(playerNames).toHaveText(['Aaron Bowler']);
  await page.getByLabel('Role filter').selectOption({ label: 'Select…' });
  await page.getByLabel('Search players').fill('Zara');
  await expect(playerNames).toHaveText(['Zara Batter']);
  await page.getByLabel('Search players').fill('');

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 768, height: 900 },
    { width: 390, height: 844 },
    { width: 360, height: 780 },
  ]) {
    await page.setViewportSize(viewport);
    const layout = await page.evaluate(() => {
      const directory = document.querySelector('.players-directory');
      const filters = document.querySelector('.people-filters');
      const list = directory.querySelector('.list');
      const cards = [...directory.querySelectorAll('.person-row')];
      const header = directory.querySelector('.players-directory-heading');
      const addButton = header.querySelector('.button');
      const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
      return {
        documentOverflow:
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        directoryOverflow: directory.scrollWidth - directory.clientWidth,
        filtersOverflow: filters.scrollWidth - filters.clientWidth,
        columns,
        cardHeights: cards.map((card) => card.getBoundingClientRect().height),
        headerAlignment:
          Math.abs(
            header.getBoundingClientRect().top +
              header.getBoundingClientRect().height / 2 -
              (addButton.getBoundingClientRect().top + addButton.getBoundingClientRect().height / 2),
          ),
        allCardsKeepSeparateEditActions: cards.every(
          (card) => card.tagName !== 'A' && card.querySelector('.icon-button[aria-label^="Edit "]'),
        ),
      };
    });

    expect(layout.documentOverflow).toBeLessThanOrEqual(1);
    expect(layout.directoryOverflow).toBeLessThanOrEqual(1);
    expect(layout.filtersOverflow).toBeLessThanOrEqual(1);
    expect(layout.columns).toBe(viewport.width < 768 ? 1 : 2);
    expect(Math.max(...layout.cardHeights) - Math.min(...layout.cardHeights)).toBeLessThanOrEqual(
      1,
    );
    expect(layout.headerAlignment).toBeLessThanOrEqual(1);
    expect(layout.allCardsKeepSeparateEditActions).toBe(true);
  }
});

test('team directory cards and toolbar adapt without changing team actions', async ({ page }) => {
  await page.goto('/app/');
  await page.getByLabel('Your scorer name').fill('Team directory');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.goto('/app/teams/');

  for (const name of ['Falcons', 'Rovers', 'Tigers']) {
    await page.getByRole('button', { name: 'Add team', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    await dialog.getByRole('button', { name: 'Save team', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }

  await expect(page.locator('.teams-directory-summary')).toContainText('3 active teams');
  await expect(page.locator('.teams-directory .person-row')).toHaveCount(3);
  await expect(page.locator('.teams-directory .avatar svg')).toHaveCount(3);
  await expect(page.locator('.teams-directory .person-row').first()).toContainText('0 squad members');
  await page.getByLabel('Search teams').fill('Rovers');
  await expect(page.locator('.teams-directory .person-row')).toHaveCount(1);
  await page.getByLabel('Search teams').fill('');

  for (const viewport of [
    { width: 1440, height: 900, columns: 3 },
    { width: 768, height: 900, columns: 2 },
    { width: 390, height: 844, columns: 1 },
    { width: 360, height: 780, columns: 1 },
  ]) {
    await page.setViewportSize(viewport);
    const layout = await page.evaluate(() => {
      const directory = document.querySelector('.teams-directory');
      const list = directory.querySelector('.list');
      const cards = [...directory.querySelectorAll('.person-row')];
      const filters = directory.querySelector('.teams-filters');
      return {
        documentOverflow:
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        directoryOverflow: directory.scrollWidth - directory.clientWidth,
        filtersOverflow: filters.scrollWidth - filters.clientWidth,
        columns: getComputedStyle(list).gridTemplateColumns.split(' ').length,
        cardHeights: cards.map((card) => card.getBoundingClientRect().height),
        actionsPresent: cards.every(
          (card) =>
            card.querySelector('.button')?.textContent.includes('Statistics') &&
            card.querySelector('.icon-button[aria-label^="Edit "]'),
        ),
      };
    });

    expect(layout.documentOverflow).toBeLessThanOrEqual(1);
    expect(layout.directoryOverflow).toBeLessThanOrEqual(1);
    expect(layout.filtersOverflow).toBeLessThanOrEqual(1);
    expect(layout.columns).toBe(viewport.columns);
    expect(Math.max(...layout.cardHeights) - Math.min(...layout.cardHeights)).toBeLessThanOrEqual(
      1,
    );
    expect(layout.actionsPresent).toBe(true);
  }

  await page.getByRole('button', { name: 'Edit Falcons', exact: true }).click();
  await page.getByRole('button', { name: 'Archive team', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm archive', exact: true }).click();
  await expect(page.locator('.teams-directory .person-row')).toHaveCount(2);
  await expect(page.locator('.teams-directory-summary')).toContainText('2 active teams');
  await page.getByLabel('Show archived teams').check();
  await expect(page.locator('.teams-directory .person-row')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Edit Falcons', exact: true })).toBeVisible();
});

test('player and team profiles preview, replace, remove, and retain images after refresh', async ({
  page,
  context,
}) => {
  await page.goto('/app/');
  await page.getByLabel('Your scorer name').fill('Profile editor');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/players/');

  await page.getByRole('button', { name: 'Add player', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Original Player');
  await dialog.getByLabel('Player picture').setInputFiles({
    name: 'unsupported.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>'),
  });
  await expect(dialog.getByRole('alert')).toContainText('Choose a JPG, PNG, or WebP image.');
  await dialog
    .getByLabel('Player picture')
    .setInputFiles(await imageFile(page, '#1a7f51'));
  await expect(dialog.locator('.profile-image-preview .avatar-photo')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save player' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Edit Original Player' }).click();
  dialog = page.getByRole('dialog');
  const originalImage = await dialog
    .locator('.profile-image-preview .avatar-photo')
    .getAttribute('src');
  await dialog.getByLabel('Name', { exact: true }).fill('Renamed Player');
  await dialog
    .getByLabel('Player picture')
    .setInputFiles(await imageFile(page, '#bb4422', 'replacement.png'));
  await expect(dialog.locator('.profile-image-preview .avatar-photo')).not.toHaveAttribute(
    'src',
    originalImage,
  );
  await dialog.getByRole('button', { name: 'Save player' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Renamed Player', exact: true })).toBeVisible();
  await expect(
    page.locator('.person-row').filter({ hasText: 'Renamed Player' }).locator('.avatar-photo'),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Renamed Player', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Renamed Player', exact: true })).toBeVisible();
  await expect(page.locator('.player-profile-avatar .avatar-photo')).toBeVisible();
  await page.getByRole('tab', { name: 'Bowling', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bowling statistics' })).toBeVisible();
  await page.getByRole('tab', { name: 'Fielding', exact: true }).click();
  await expect(page.getByText('Fielding detail is not recorded yet')).toBeVisible();
  await page.getByRole('link', { name: 'Edit profile' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Edit Renamed Player' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Remove picture' }).click();
  await expect(dialog.locator('.profile-image-preview .avatar-photo')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Save player' }).click();
  await expect(page.locator('.person-row').filter({ hasText: 'Renamed Player' }).locator('.avatar-photo')).toHaveCount(0);

  await page.goto('/app/teams/');
  await page.getByRole('button', { name: 'Add team', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Original XI');
  await dialog.getByLabel('Team logo').setInputFiles(await imageFile(page, '#1a7f51'));
  await expect(dialog.locator('.profile-image-preview .avatar-photo')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save team' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Edit Original XI' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Renamed XI');
  await dialog
    .getByLabel('Team logo')
    .setInputFiles(await imageFile(page, '#bb4422', 'replacement-logo.png'));
  await dialog.getByRole('button', { name: 'Save team' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Renamed XI', { exact: true })).toBeVisible();
  await expect(
    page.locator('.person-row').filter({ hasText: 'Renamed XI' }).locator('.avatar-photo'),
  ).toBeVisible();
});
