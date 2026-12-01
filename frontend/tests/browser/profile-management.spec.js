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
