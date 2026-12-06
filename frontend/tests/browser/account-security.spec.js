import { test, expect } from '@playwright/test';

const signedInSession = {
  authenticated: true,
  teamId: 'CRS-123456',
  workspaceKey: 'CRS-123456',
  teamName: 'Demo Team',
  memberId: 'owner-member',
  role: 'owner',
};

async function mockSignedInAccount(page) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(signedInSession) }),
  );
  await page.route('**/api/team/members', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ members: [] }) }),
  );
  await page.route('**/api/auth/logout', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }),
  );
  await page.route('**/api/sync/push', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ applied: [], rejected: [], pushedAt: new Date().toISOString() }),
    }),
  );
  await page.route('**/api/sync/pull**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ records: [], pulledAt: new Date().toISOString(), hasMore: false }),
    }),
  );
}

test('session endpoint reports an absent session as unauthorized, not a server failure', async ({
  request,
}) => {
  const response = await request.get('/api/auth/me/');
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ authenticated: false });
});

test('login UI distinguishes successful login, bad credentials, lockout, and service failure', async ({
  browser,
}) => {
  const scenarios = [
    {
      password: 'ValidPass123',
      status: 200,
      body: { teamId: 'CRS-123456', teamName: 'Demo Team', memberId: 'owner', role: 'owner' },
      expected: 'redirect',
    },
    {
      password: 'WrongPass123',
      status: 401,
      body: { error: 'Team ID or password is incorrect.' },
      expected: 'Team ID or password is incorrect.',
    },
    {
      password: 'LockedPass123',
      status: 429,
      body: { error: 'Sign in temporarily unavailable.', retryAfter: 600 },
      expected: 'Sign in temporarily unavailable.',
    },
    {
      password: 'UnavailablePass123',
      status: 503,
      body: { error: 'MongoDB is not configured.' },
      expected: 'MongoDB is not configured.',
    },
  ];

  for (const scenario of scenarios) {
    const page = await browser.newPage();
    await page.route('**/api/auth/login', (route) =>
      route.fulfill({
        status: scenario.status,
        contentType: 'application/json',
        body: JSON.stringify(scenario.body),
      }),
    );
    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ authenticated: false }),
      }),
    );
    await page.goto('/account/login/');
    await page.getByLabel('Team ID').fill('CRS-123456');
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(scenario.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    if (scenario.expected === 'redirect') {
      await expect(page).toHaveURL(/\/app\/?$/);
    } else {
      await expect(page.locator('.auth-error[role="alert"]')).toContainText(scenario.expected);
    }
    await page.close();
  }
});

test('Backup Now starts the existing synchronization workflow', async ({ page }) => {
  await mockSignedInAccount(page);
  let syncRequests = 0;
  await page.route('**/api/sync/push', async (route) => {
    syncRequests++;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ applied: [], rejected: [], pushedAt: new Date().toISOString() }),
    });
  });
  await page.route('**/api/sync/pull**', async (route) => {
    syncRequests++;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ records: [], pulledAt: new Date().toISOString(), hasMore: false }),
    });
  });
  await page.goto('/account/settings/');
  await page.getByRole('button', { name: 'Backup Now' }).click();
  await expect.poll(() => syncRequests).toBeGreaterThan(0);
});

test('Back returns from account settings to the workspace', async ({ page }) => {
  await mockSignedInAccount(page);
  await page.goto('/account/settings/');
  const back = page.getByRole('link', { name: 'Back' });
  const heading = page.getByRole('heading', { name: 'Account Settings' });
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const [backBox, headingBox, mainBox, mainPadding, arrowBox] = await Promise.all([
      back.boundingBox(),
      heading.boundingBox(),
      page.locator('.account-settings-main').boundingBox(),
      page
        .locator('.account-settings-main')
        .evaluate((element) => parseFloat(getComputedStyle(element).paddingLeft)),
      back.locator('svg').boundingBox(),
    ]);
    expect(backBox).not.toBeNull();
    expect(headingBox).not.toBeNull();
    expect(backBox.x).toBeCloseTo((mainBox?.x ?? 0) + mainPadding, 0);
    expect(headingBox.x).toBeCloseTo(backBox.x, 0);
    expect(backBox.y + backBox.height).toBeLessThanOrEqual(headingBox.y);
    expect(backBox.height).toBeGreaterThanOrEqual(40);
    expect(arrowBox?.width).toBe(17);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await back.click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true }).first()).toBeVisible();
});

test('profile sign-out dialog can be cancelled or escaped without leaving a blocking backdrop', async ({
  page,
}) => {
  await mockSignedInAccount(page);
  await page.goto('/app/');
  await expect(
    page.getByRole('heading', { name: 'Dashboard', exact: true }).first(),
  ).toBeVisible();

  const accountMenu = page
    .locator('.desktop-topbar')
    .getByRole('button', { name: 'Open account and more options' });
  await accountMenu.click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  const dialog = page.locator('dialog.sheet[open]');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(accountMenu).toBeFocused();

  await page.getByRole('link', { name: 'View teams' }).click();
  await expect(page).toHaveURL(/\/app\/teams\/$/);
  await page.goto('/app/');
  await accountMenu.click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/account/settings/');
    await expect(page.getByRole('heading', { name: 'Account Settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    const mobileDialog = page.locator('dialog.sheet[open]');
    await expect(mobileDialog).toBeVisible();
    const box = await mobileDialog.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    await mobileDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(mobileDialog).toBeHidden();
  }
});

test('a slow pending sync can be cancelled without losing its local operation or trapping the page', async ({
  page,
}) => {
  await mockSignedInAccount(page);
  await page.route('**/api/sync/push', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Retry later"}' });
  });
  await page.goto('/account/settings/');
  await expect(page.getByRole('heading', { name: 'Account Settings' })).toBeVisible();

  const pending = await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('crease-local');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const workspaceId = await new Promise((resolve, reject) => {
      const request = database.transaction('syncMeta').objectStore('syncMeta').getAll();
      request.onsuccess = () => resolve(request.result[0].workspaceId);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(['pendingChanges', 'syncMeta'], 'readwrite');
      transaction.objectStore('pendingChanges').put({
        id: `${workspaceId}:teams:pending-team`,
        changeId: 'pending-sign-out-change',
        workspaceId,
        table: 'teams',
        recordId: 'pending-team',
        data: { id: 'pending-team', workspaceId, name: 'Pending team' },
        deleted: false,
        baseRevision: 0,
        queuedAt: new Date().toISOString(),
      });
      const metaStore = transaction.objectStore('syncMeta');
      const getMeta = metaStore.get(workspaceId);
      getMeta.onsuccess = () => metaStore.put({ ...getMeta.result, syncStatus: 'pending' });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    return { workspaceId };
  });

  await page.getByRole('button', { name: 'Sign out' }).click();
  const dialog = page.locator('dialog.sheet[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/app\/$/);

  const pendingAfterCancel = await page.evaluate(async ({ workspaceId }) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('crease-local');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const request = database
      .transaction('pendingChanges')
      .objectStore('pendingChanges')
      .get(`${workspaceId}:teams:pending-team`);
    return await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(Boolean(request.result));
      request.onerror = () => reject(request.error);
    });
  }, pending);
  expect(pendingAfterCancel).toBe(true);
});

test('confirmed sign-out redirects only after the logout API succeeds', async ({ page }) => {
  await mockSignedInAccount(page);
  await page.route('**/api/auth/logout', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }),
  );
  await page.goto('/account/settings/');
  await expect(page.getByRole('heading', { name: 'Account Settings' })).toBeVisible();
  const accountWorkspace = await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('crease-local');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(['syncMeta', 'players'], 'readwrite');
    const getMeta = transaction.objectStore('syncMeta').getAll();
    const playerId = 'retained-local-signout-player';
    return new Promise((resolve, reject) => {
      getMeta.onsuccess = () => {
        const syncMeta = getMeta.result[0];
        transaction.objectStore('players').put({
          id: playerId,
          workspaceId: syncMeta.workspaceId,
          name: 'Retained local player',
        });
      };
      getMeta.onerror = () => reject(getMeta.error);
      transaction.oncomplete = () =>
        resolve({ workspaceId: getMeta.result[0].workspaceId, playerId });
      transaction.onerror = () => reject(transaction.error);
    });
  });
  await page.getByRole('button', { name: 'Sign out' }).click();
  const dialog = page.locator('dialog.sheet[open]');
  await expect(dialog).toContainText('Are you sure you want to sign out?');
  await dialog.getByRole('button', { name: 'Confirm Sign Out' }).click();
  await expect(page).toHaveURL(/\/account\/login\/$/);
  const retainedState = await page.evaluate(async ({ workspaceId, playerId }) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('crease-local');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(['players', 'workspaces', 'syncMeta', 'appState']);
      const player = transaction.objectStore('players').get(playerId);
      const workspace = transaction.objectStore('workspaces').get(workspaceId);
      const meta = transaction.objectStore('syncMeta').get(workspaceId);
      const active = transaction.objectStore('appState').get('active-workspace');
      transaction.oncomplete = () =>
        resolve({
          player: player.result?.name,
          workspace: Boolean(workspace.result),
          syncMeta: Boolean(meta.result),
          activeWorkspace: active.result?.workspaceId,
        });
      transaction.onerror = () => reject(transaction.error);
    });
  }, accountWorkspace);
  expect(retainedState).toEqual({
    player: 'Retained local player',
    workspace: true,
    syncMeta: true,
    activeWorkspace: undefined,
  });
});

test('a logout API failure still completes immediate client sign-out and redirects to login', async ({ page }) => {
  await mockSignedInAccount(page);
  await page.route('**/api/auth/logout', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Sign out is temporarily unavailable.' }),
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/account/settings/');
  await expect(page.getByRole('heading', { name: 'Account Settings' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  const dialog = page.locator('dialog.sheet[open]');
  await expect(dialog).toContainText('Are you sure you want to sign out?');
  await dialog.getByRole('button', { name: 'Confirm Sign Out' }).click();
  await expect(page).toHaveURL(/\/account\/login\/$/);
});

test('account owners can update login credentials in responsive security dialogs', async ({
  page,
}) => {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        authenticated: true,
        teamId: 'CRS-123456',
        workspaceKey: 'CRS-123456',
        teamName: 'Demo Team',
        memberId: 'owner-member',
        role: 'owner',
      }),
    }),
  );
  await page.route('**/api/team/members', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ members: [] }),
    }),
  );

  let teamIdRequest;
  await page.route('**/api/account/team-id', async (route) => {
    teamIdRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, teamId: 'ROYAL-CLUB' }),
    });
  });

  let passwordRequest;
  await page.route('**/api/account/password', async (route) => {
    passwordRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/account/settings/');
  await expect(page.getByRole('heading', { name: 'Account Settings' })).toBeVisible();
  const security = page.locator('#security');
  await expect(security.getByText('Team ID', { exact: true })).toBeVisible();
  await expect(security.getByText('CRS-123456')).toBeVisible();

  await security.getByRole('button', { name: 'Edit Team ID' }).click();
  const teamDialog = page.getByRole('dialog');
  await teamDialog.getByRole('textbox', { name: 'New Team ID' }).fill('royal-club');
  await teamDialog
    .getByRole('textbox', { name: 'Current Password', exact: true })
    .fill('CurrentPass123');
  await teamDialog.getByRole('button', { name: 'Continue' }).click();
  await expect(teamDialog.getByRole('heading', { name: 'Confirm your new Team ID' })).toBeVisible();
  await teamDialog.getByRole('button', { name: 'Confirm and save' }).click();

  await expect(security.getByText('ROYAL-CLUB')).toBeVisible();
  await expect(security.getByRole('status')).toContainText('Team ID updated');
  expect(teamIdRequest).toEqual({
    newTeamId: 'ROYAL-CLUB',
    currentPassword: 'CurrentPass123',
  });

  await security.getByRole('button', { name: 'Change Password' }).click();
  const passwordDialog = page.getByRole('dialog', { name: 'Change Password' });
  await passwordDialog
    .getByRole('textbox', { name: 'Current Password', exact: true })
    .fill('CurrentPass123');
  await passwordDialog
    .getByRole('textbox', { name: 'New Password', exact: true })
    .fill('NewPass456');
  await passwordDialog
    .getByRole('textbox', { name: 'Confirm New Password', exact: true })
    .fill('NewPass456');
  await passwordDialog.getByRole('button', { name: 'Show current password' }).click();
  await expect(
    passwordDialog.getByRole('textbox', { name: 'Current Password', exact: true }),
  ).toHaveAttribute('type', 'text');
  await passwordDialog.getByRole('button', { name: 'Save new password' }).click();

  await expect(security.getByRole('status')).toContainText('Other signed-in devices');
  expect(passwordRequest).toEqual({
    currentPassword: 'CurrentPass123',
    newPassword: 'NewPass456',
    confirmPassword: 'NewPass456',
  });
});

test('account settings dashboard stays usable across desktop, tablet, and mobile widths', async ({
  page,
}) => {
  await mockSignedInAccount(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/account/settings/');
  await expect(page.getByRole('heading', { name: 'Account Settings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Backup' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Account Details' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Import Team' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Team Members' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Invite Member' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sign Out' })).toBeVisible();
  await expect(page.getByText('Changes waiting for backup')).toBeVisible();
  await expect(page.getByText('Last backup Not yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Backup Now' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/app/');

  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.app-workspace')).toHaveCSS(
      'margin-left',
      width < 1024 ? '0px' : width < 1200 ? '232px' : '252px',
    );
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow, `horizontal overflow at ${width}px`).toBe(false);
    if (width <= 1023) {
      await expect(page.locator('.desktop-sidebar')).toBeHidden();
      await expect(page.locator('.bottom-nav')).toBeVisible();
    } else {
      await expect(page.locator('.desktop-sidebar')).toBeVisible();
      await expect(page.locator('.bottom-nav')).toBeHidden();
      await expect(page.locator('.sidebar-link.selected')).toHaveText('Settings');
    }
    const grid = await page.locator('.account-settings-grid').boundingBox();
    const invite = await page.locator('.account-settings-invite').boundingBox();
    const signOut = await page.locator('.account-settings-signout').boundingBox();
    expect(invite?.width).toBeCloseTo(grid?.width ?? 0, 0);
    expect(signOut?.width).toBeCloseTo(grid?.width ?? 0, 0);
    const signOutCopy = await page.locator('.account-settings-signout > div').boundingBox();
    const signOutButton = await page
      .locator('.account-settings-signout')
      .getByRole('button', { name: 'Sign out' })
      .boundingBox();
    if (width > 600) {
      expect(signOutButton?.x).toBeGreaterThanOrEqual(
        (signOutCopy?.x ?? 0) + (signOutCopy?.width ?? 0),
      );
    } else {
      expect(signOutButton?.y).toBeGreaterThanOrEqual(
        (signOutCopy?.y ?? 0) + (signOutCopy?.height ?? 0),
      );
    }
    if (width === 1280) {
      await page.getByRole('button', { name: 'Collapse navigation' }).click();
      await expect(page.locator('.account-settings-shell')).toHaveClass(/sidebar-collapsed/);
      await expect(page.locator('.app-workspace')).toHaveCSS('margin-left', '76px');
      await page.getByRole('button', { name: 'Expand navigation' }).click();
      await expect(page.locator('.app-workspace')).toHaveCSS('margin-left', '252px');
    }
    const nameField = await page.getByLabel('Name').boundingBox();
    expect(nameField?.width).toBeGreaterThan(0);
    expect((nameField?.x ?? 0) + (nameField?.width ?? 0)).toBeLessThanOrEqual(width);
  }
});

test('team member roster and invitation form retain their API workflows', async ({ page }) => {
  await mockSignedInAccount(page);
  let inviteRequest;
  await page.route('**/api/team/members', async (route) => {
    if (route.request().method() === 'POST') {
      inviteRequest = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ inviteUrl: 'https://crease.example/invite/one-time-token' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        members: [
          {
            memberId: 'member-1',
            displayName: 'Nadia Khan',
            role: 'scorer',
            activatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    });
  });

  await page.goto('/account/settings/');
  await expect(page.getByText('Nadia Khan')).toBeVisible();
  await expect(page.locator('.member-role-badge').getByText('Scorer', { exact: true })).toBeVisible();
  await page.getByLabel('Name').fill('Sam');
  await page.getByLabel('Role').selectOption('viewer');
  await page.getByLabel('Email (optional)').fill('sam@example.test');
  await page.getByRole('button', { name: 'Create Invite Link' }).click();
  await expect(page.getByText('Link created. Expires in 7 days.')).toBeVisible();
  expect(inviteRequest).toEqual({
    displayName: 'Sam',
    role: 'viewer',
    email: 'sam@example.test',
  });
});
