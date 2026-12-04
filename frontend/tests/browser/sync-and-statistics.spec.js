import { test, expect } from '@playwright/test';

async function workspace(page) {
  await page.goto('/app/');
  await page.getByLabel('Your scorer name').fill('Sync scorer');
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.getByText('Your scorebook starts here')).toBeVisible();
}

async function rankingCardLayout(page) {
  return page.evaluate(() => {
    const categories = {
      batters: [
        ['innings', 'Innings'],
        ['runs', 'Runs'],
        ['average', 'Average'],
        ['strikeRate', 'Strike Rate'],
        ['fours', 'Fours'],
        ['sixes', 'Sixes'],
        ['fifties', 'Fifties'],
        ['hundreds', 'Hundreds'],
      ],
      bowlers: [
        ['matches', 'Matches'],
        ['overs', 'Overs'],
        ['maidens', 'Maidens'],
        ['conceded', 'Runs'],
        ['wickets', 'Wickets'],
        ['bowlingAverage', 'Average'],
        ['economy', 'Economy'],
        ['bowlingStrikeRate', 'Strike Rate'],
        ['threeWickets', '3W'],
        ['fourWickets', '4W'],
        ['fiveWickets', '5W'],
      ],
      'all-rounders': [
        ['matches', 'Matches'],
        ['runs', 'Runs'],
        ['average', 'Average'],
        ['strikeRate', 'Strike Rate'],
        ['fours', 'Fours'],
        ['sixes', 'Sixes'],
        ['fifties', 'Fifties'],
        ['hundreds', 'Hundreds'],
        ['overs', 'Overs'],
        ['wickets', 'Wickets'],
        ['bowlingAverage', 'Bowl Avg'],
        ['economy', 'Economy'],
      ],
    };
    const grid = document.createElement('div');
    grid.className = 'ranking-cards';
    grid.style.cssText =
      'position:fixed;top:0;left:0;width:min(1180px,calc(100vw - 24px));visibility:hidden;pointer-events:none;z-index:-1';
    for (const [category, items] of Object.entries(categories)) {
      for (let rank = 1; rank <= 2; rank++) {
        const card = document.createElement('a');
        card.className = `ranking-card ranking-card-${rank} ranking-card-category-${category}`;
        card.href = '/app/player/?id=sample';
        card.setAttribute('aria-label', "View Sample Player's profile");
        const metrics = items
          .map(([key, label]) => `<div data-stat="${key}"><dt>${label}</dt><dd>12</dd></div>`)
          .join('');
        card.innerHTML = `<div class="ranking-card-header"><span class="rank-badge rank-${rank}">${rank}</span><div class="ranking-avatar"></div><div class="ranking-card-player"><span>Sample Player</span><div class="ranking-card-meta"><span>12 matches</span></div></div><div class="ranking-card-primary"><strong>209 runs</strong><span>Batting Performance</span></div></div><dl class="ranking-stat-strip ranking-stat-strip-${category}">${metrics}</dl>`;
        grid.append(card);
      }
    }
    document.body.append(grid);
    const visibleItems = (element) =>
      [...element.children].filter((child) => getComputedStyle(child).display !== 'none');
    const columnCount = (element) =>
      new Set(
        visibleItems(element).map((child) =>
          Math.round(child.getBoundingClientRect().left),
        ),
      ).size;
    const result = {
      cards: {
        columns: columnCount(grid),
        widths: [...grid.children].slice(0, 2).map((card) => card.getBoundingClientRect().width),
        rowGap: parseFloat(getComputedStyle(grid).rowGap),
        columnGap: parseFloat(getComputedStyle(grid).columnGap),
        firstPlaceBackground: getComputedStyle(grid.children[0]).backgroundColor,
        secondPlaceBackground: getComputedStyle(grid.children[1]).backgroundColor,
        headerAligned: [...grid.children].slice(0, 2).every((card) => {
          const identity = card.querySelector('.ranking-card-player').getBoundingClientRect();
          const performance = card.querySelector('.ranking-card-primary').getBoundingClientRect();
          return identity.right <= performance.left;
        }),
        clickableCards: [...grid.children]
          .slice(0, 2)
          .filter(
            (card) =>
              card.tagName === 'A' &&
              card.getAttribute('href') === '/app/player/?id=sample',
          ).length,
      },
      metrics: Object.fromEntries(
        Object.entries(categories).map(([category]) => {
          const strip = grid.querySelector(`.ranking-stat-strip-${category}`);
          const visible = visibleItems(strip).sort((a, b) => {
            const rectA = a.getBoundingClientRect();
            const rectB = b.getBoundingClientRect();
            return rectA.top - rectB.top || rectA.left - rectB.left;
          });
          return [
            category,
            {
              columns: columnCount(strip),
              rows: new Set(
                visible.map((item) =>
                  Math.round(item.getBoundingClientRect().top),
                ),
              ).size,
              count: visible.length,
              labels: visible.map((item) => item.querySelector('dt').textContent.trim()),
              rowGap: parseFloat(getComputedStyle(strip).rowGap),
              labelAlignment: getComputedStyle(strip.querySelector('dt')).textAlign,
              valueAlignment: getComputedStyle(strip.querySelector('dd')).textAlign,
              valueFontSize: parseFloat(getComputedStyle(strip.querySelector('dd')).fontSize),
              cellBackground: getComputedStyle(visible[0]).backgroundColor,
              fits: strip.scrollWidth <= strip.clientWidth + 1,
            },
          ];
        }),
      ),
    };
    grid.remove();
    return result;
  });
}

test('empty dashboard stays compact, balanced, and usable across screen sizes', async ({
  page,
}) => {
  await workspace(page);

  await expect(page.locator('.dashboard-stat-card')).toHaveCount(3);
  await expect(page.locator('.dashboard-stat-content > span')).toHaveText([
    'Total Matches',
    'Completed Matches',
    'Teams',
  ]);
  await expect(page.locator('.dashboard-empty-state')).toHaveCount(2);
  await expect(page.getByRole('link', { name: /Start a Match/ })).toBeVisible();
  await expect(page.locator('.quick-actions-panel .quick-action-link')).toHaveCount(3);

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 768, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 780 },
  ]) {
    await page.setViewportSize(viewport);
    const layout = await page.evaluate(() => {
      const dashboard = document.querySelector('.dashboard-view');
      const stats = document.querySelector('.dashboard-stat-grid');
      const main = document.querySelector('.dashboard-main-grid');
      const panels = [...document.querySelectorAll('.dashboard-overview-grid > .dashboard-panel')];
      const cardWidths = [...document.querySelectorAll('.dashboard-stat-card')].map((card) =>
        card.getBoundingClientRect().width,
      );
      const columns = (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length;
      return {
        dashboardOverflow:
          dashboard.scrollWidth - dashboard.clientWidth,
        documentOverflow:
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        statColumns: columns(stats),
        mainColumns: columns(main),
        panelHeights: panels.map((panel) => panel.getBoundingClientRect().height),
        cardWidths,
        quickActionsVisible:
          getComputedStyle(document.querySelector('.quick-actions-panel')).display !== 'none',
      };
    });

    expect(layout.dashboardOverflow).toBeLessThanOrEqual(1);
    expect(layout.documentOverflow).toBeLessThanOrEqual(1);
    expect(layout.quickActionsVisible).toBe(true);
    expect(layout.panelHeights.every((height) => height < 180)).toBe(true);
    expect(layout.statColumns).toBe(viewport.width <= 699 ? 1 : 3);
    expect(layout.mainColumns).toBe(viewport.width <= 699 ? 1 : 2);
    if (viewport.width >= 900) {
      expect(Math.max(...layout.cardWidths) - Math.min(...layout.cardWidths)).toBeLessThanOrEqual(
        1,
      );
    }
  }
});

test('account menu toggles, closes outside and closes with Escape at mobile and desktop widths', async ({
  page,
}) => {
  await workspace(page);
  for (const width of [320, 430, 1024]) {
    await page.setViewportSize({ width, height: 820 });
    const header = page.locator(
      width < 768
        ? '.mobile-header-actions'
        : '.desktop-topbar',
    );
    const menu = header.getByRole('button', { name: 'Open account and more options' });
    await menu.click();
    const panel = page.locator('.header-more-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Settings', exact: true })).toBeVisible();
    await menu.click();
    await expect(panel).toHaveCount(0);
    await menu.click();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(menu).toBeFocused();
    await menu.click();
    await page.getByRole('heading', { name: 'Dashboard', exact: true }).first().click();
    await expect(panel).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test('signed-in profile dropdown keeps only essential account actions and hides healthy sync status', async ({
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
  await page.goto('/app/');
  const menuButton = page.getByRole('button', { name: 'Open account and more options' });
  await expect(menuButton).toBeVisible();
  await menuButton.click();

  const panel = page.locator('.account-more-panel');
  await expect(panel.locator('.team-account-identity strong')).toHaveText('Demo Team');
  await expect(panel.locator('.team-account-identity small')).toHaveText('CRS-123456 · Owner');
  await expect(panel.getByRole('link', { name: 'My Profile', exact: true })).toHaveAttribute(
    'href',
    '/account/settings/',
  );
  await expect(panel.getByRole('link', { name: 'Settings', exact: true })).toHaveAttribute(
    'href',
    '/app/more/',
  );
  await expect(panel.getByRole('button', { name: 'Sign Out', exact: true })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Account Settings', exact: true })).toHaveCount(0);
  await expect(panel.getByRole('link', { name: 'Security', exact: true })).toHaveCount(0);
  await expect(panel.locator('.sync-status-bar')).toHaveCount(0);
  await expect(panel.locator('.account-menu-actions > *')).toHaveCount(3);

  for (const width of [320, 375, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    const bounds = await panel.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, viewport: innerWidth };
    });
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(bounds.viewport);
  }

  await panel.getByRole('link', { name: 'My Profile', exact: true }).click();
  await expect(page).toHaveURL(/\/account\/settings\/$/);
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Open account and more options' }).click();
  await page.locator('.account-more-panel').getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/app\/more\/$/);
  await expect(page.locator('.settings-category-list')).toBeVisible();
});

test('offline and installation settings remain readable and contained across viewport sizes', async ({
  page,
}) => {
  await workspace(page);
  await page.goto('/app/more/');
  await page.getByRole('button', { name: /Offline & App/ }).click();
  for (const width of [320, 360, 390, 414, 768, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    for (const theme of ['green', 'red-ball', 'blue']) {
      await page.evaluate((nextTheme) => {
        if (nextTheme === 'green') document.documentElement.removeAttribute('data-theme');
        else document.documentElement.setAttribute('data-theme', nextTheme);
      }, theme);
      const card = page.locator('.offline-settings-card');
      await expect(card).toBeVisible();
      await expect(card.getByRole('status')).toBeVisible();
      await expect(card.getByRole('heading', { name: 'Use Crease Offline' })).toBeVisible();
      await expect(card.getByRole('button', { name: /^(Install App|Installed)$/ })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Check for Updates' })).toBeVisible();
      await expect(card.getByText('How to Install')).toBeVisible();
      await expect(card.locator('details[open]')).toHaveCount(0);
      const bounds = await card.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width, viewport: innerWidth };
      });
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(bounds.viewport);
      expect(bounds.width).toBeLessThanOrEqual(bounds.viewport);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBe(true);
    }
  }
  await page.setViewportSize({ width: 390, height: 860 });
  await page.screenshot({ path: 'test-results/offline-settings-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'test-results/offline-settings-desktop.png', fullPage: true });
});

test('About explains Crease and its supported rules in a compact responsive layout', async ({
  page,
}) => {
  await workspace(page);
  await page.goto('/app/more/');
  await page.getByRole('button', { name: /About Crease/ }).click();

  await expect(page.getByRole('heading', { name: 'About Crease', exact: true })).toBeVisible();
  await expect(page.getByText('Your game, recorded.')).toBeVisible();
  await expect(
    page.getByText(
      'Crease makes cricket scoring simple. Record matches, manage teams, track players and explore match statistics.',
    ),
  ).toBeVisible();
  for (const feature of ['Manage Teams', 'Score Matches', 'Track Statistics', 'Sync Your Data']) {
    await expect(page.getByRole('heading', { name: feature })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Cricket Rules' })).toBeVisible();
  const rules = page.locator('.about-supported-rules');
  await expect(rules.locator('summary')).toHaveText('View Supported Rules');
  await expect(rules).not.toHaveAttribute('open', '');

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const columnCount = await page
      .locator('.about-feature-grid')
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
    expect(columnCount).toBe(width > 640 ? 2 : 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }

  await rules.locator('summary').click();
  await expect(rules).toContainText('Retired hurt or out');
  await expect(rules).toContainText('DLS');
  await expect(rules).toContainText('run out');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'About Crease', exact: true })).toHaveCount(0);
});

test('Team Account keeps sync, account links, profile editing, and sign out organized', async ({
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
  await page.goto('/app/more/');
  await page.getByRole('button', { name: /Team Account/ }).click();

  await expect(page.getByRole('heading', { name: 'Team Account', exact: true })).toBeVisible();
  await expect(page.getByText('Demo Team', { exact: true })).toBeVisible();
  await expect(page.getByText('CRS-123456', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sync Now' })).toBeVisible();
  await expect(page.getByText(/Last sync/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Account Settings' })).toHaveAttribute(
    'href',
    '/account/settings/',
  );
  await expect(page.getByRole('link', { name: 'Security' })).toHaveAttribute(
    'href',
    '/account/settings/#security',
  );
  await expect(page.getByRole('heading', { name: 'Your Profile' })).toBeVisible();
  await page.getByLabel('Display Name').fill('Nadia Khan');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByLabel('Display Name')).toHaveValue('Nadia Khan');
  await expect(page.getByRole('heading', { name: 'Sign Out' })).toBeVisible();
  await expect(page.locator('.team-account-signout .signout-link')).toBeVisible();
  await page.locator('.team-account-signout .signout-link').click();
  const signOutDialog = page.getByRole('dialog', { name: 'Sign out of Crease?' });
  await expect(signOutDialog).toBeVisible();
  await signOutDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(signOutDialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Team Account', exact: true })).toBeVisible();

  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const columns = await page
      .locator('.team-account-layout')
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
    expect(columns).toBe(width <= 640 ? 1 : 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test('statistics shows compact offline-ready Top 20 controls without desktop overflow', async ({
  page,
}) => {
  await workspace(page);
  await page.goto('/app/statistics/');
  await expect(page.getByRole('tab', { name: 'Batters' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Top Batters' })).toBeVisible();
  await expect(page.getByText('Batting Performance', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Team')).toHaveValue('');
  await expect(page.getByLabel('Team').locator('option:checked')).toHaveText('All Teams');
  await expect(page.getByLabel('Match format').locator('option:checked')).toHaveText('All Formats');
  await expect(page.getByLabel('Time period').locator('option:checked')).toHaveText('All Time');
  await expect(page.getByText('0 players')).toBeVisible();
  await page.getByRole('tab', { name: 'Bowlers' }).click();
  await expect(page.getByLabel('Ranking')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Top Bowlers' })).toBeVisible();
  await expect(page.getByText('Bowling Performance', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 820 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('tab', { name: 'All-Rounders' }).click();
  await page.getByText('How rankings work').click();
  await expect(
    page.getByText(/Performance rating combines the existing batting and bowling ratings/i),
  ).toBeVisible();
  await page.screenshot({ path: 'test-results/rankings-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/rankings-desktop.png', fullPage: true });
});

test('statistics categories remain reachable and selected at narrow viewport widths', async ({
  page,
}) => {
  await workspace(page);
  await page.goto('/app/statistics/');

  const categories = ['Batters', 'Bowlers', 'All-Rounders', 'Team reports'];
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    for (const category of categories) {
      const tab = page.getByRole('tab', { name: category, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      const bounds = await tab.evaluate((element) => {
        const tabRect = element.getBoundingClientRect();
        const listRect = element.parentElement.getBoundingClientRect();
        const categoryTops = [...element.parentElement.querySelectorAll('[role="tab"]')].map(
          (item) => item.getBoundingClientRect().top,
        );
        return {
          left: tabRect.left,
          right: tabRect.right,
          listLeft: listRect.left,
          listRight: listRect.right,
          categoryTops,
          scrollLeft: element.parentElement.scrollLeft,
          clientWidth: element.parentElement.clientWidth,
          scrollWidth: element.parentElement.scrollWidth,
          tabOffset: element.offsetLeft,
        };
      });
      expect(bounds.left).toBeGreaterThanOrEqual(bounds.listLeft);
      expect(bounds.right).toBeLessThanOrEqual(bounds.listRight);
      expect(Math.max(...bounds.categoryTops) - Math.min(...bounds.categoryTops)).toBeLessThan(2);
    }
    const cardLayout = await rankingCardLayout(page);
    expect(cardLayout.cards.columns).toBe(width < 768 ? 1 : 2);
    expect(Math.abs(cardLayout.cards.widths[0] - cardLayout.cards.widths[1])).toBeLessThan(1);
    expect(cardLayout.cards.rowGap).toBe(width < 768 ? 12 : 13);
    expect(cardLayout.cards.columnGap).toBe(width < 768 ? 12 : 13);
    expect(cardLayout.cards.firstPlaceBackground).toBe('rgb(240, 253, 244)');
    expect(cardLayout.cards.secondPlaceBackground).toBe('rgb(255, 255, 255)');
    expect(cardLayout.cards.headerAligned).toBe(true);
    expect(cardLayout.cards.clickableCards).toBe(2);
    expect(cardLayout.metrics.batters).toMatchObject({
      columns: 4,
      rows: 2,
      count: 8,
      rowGap: 8,
      labelAlignment: 'center',
      valueAlignment: 'center',
      valueFontSize: width < 768 ? 11 : 12,
      cellBackground: 'rgba(0, 0, 0, 0)',
      labels: [
        'Innings',
        'Runs',
        'Average',
        'Strike Rate',
        'Fours',
        'Sixes',
        'Fifties',
        'Hundreds',
      ],
      fits: true,
    });
    expect(cardLayout.metrics.bowlers).toMatchObject({
      columns: 4,
      rows: 2,
      count: 8,
      rowGap: 8,
      labelAlignment: 'center',
      valueAlignment: 'center',
      valueFontSize: width < 768 ? 11 : 12,
      cellBackground: 'rgba(0, 0, 0, 0)',
      labels: ['Matches', 'Overs', 'Wickets', 'Economy', 'Runs', 'Average', 'Maidens', '3W'],
      fits: true,
    });
    expect(cardLayout.metrics['all-rounders']).toMatchObject({
      columns: 4,
      rows: 2,
      count: 8,
      rowGap: 8,
      labelAlignment: 'center',
      valueAlignment: 'center',
      valueFontSize: width < 768 ? 11 : 12,
      cellBackground: 'rgba(0, 0, 0, 0)',
      labels: [
        'Matches',
        'Runs',
        'Average',
        'Strike Rate',
        'Overs',
        'Wickets',
        'Bowl Avg',
        'Economy',
      ],
      fits: true,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const filterColumns = await page.locator('.ranking-filters').evaluate((element) =>
      getComputedStyle(element).gridTemplateColumns.split(' ').length,
    );
    expect(filterColumns).toBe(width < 768 ? 1 : 2);
    if (width <= 1023) {
      await expect(page.locator('.bottom-nav a.selected')).toContainText('Stats');
    } else {
      const bounds = await page.locator('.statistics-view').evaluate((element) => {
        const content = element.getBoundingClientRect();
        const sidebar = document.querySelector('.desktop-sidebar').getBoundingClientRect();
        return { left: content.left, right: content.right, sidebarRight: sidebar.right, viewport: innerWidth };
      });
      expect(bounds.left).toBeGreaterThanOrEqual(bounds.sidebarRight);
      expect(bounds.right).toBeLessThanOrEqual(bounds.viewport);
    }
  }
});

test('ranking cards open profiles with clear hover and pressed states', async ({ page }) => {
  await workspace(page);
  await page.goto('/app/statistics/');
  await page.evaluate(() => {
    const card = document.createElement('a');
    card.href = '/app/player/?id=ranking-interaction';
    card.className = 'ranking-card ranking-card-1';
    card.setAttribute('aria-label', "View Sample Player's profile");
    card.textContent = 'Sample Player';
    card.style.cssText =
      'position:fixed;top:24px;left:24px;z-index:1000;padding:20px';
    document.body.append(card);
  });

  const card = page.getByRole('link', { name: "View Sample Player's profile" });
  await expect(card).toHaveCSS('background-color', 'rgb(240, 253, 244)');
  await card.hover();
  await expect(card).toHaveCSS('text-decoration-line', 'none');
  await expect(card).toHaveCSS('transition-duration', '0.16s, 0.16s, 0.16s');

  await page.mouse.down();
  await expect
    .poll(() => card.evaluate((element) => getComputedStyle(element).transform))
    .toContain('0.99');
  await page.mouse.up();
  await expect(page).toHaveURL(/\/app\/player\/\?id=ranking-interaction/);
});

test('player profile stat boxes center data with equal spacing', async ({ page }) => {
  await workspace(page);
  await page.evaluate(() => {
    for (const kind of ['batting', 'bowling']) {
      const grid = document.createElement('div');
      grid.className = 'player-stat-grid';
      grid.dataset.testProfileGrid = kind;
      grid.style.cssText =
        'position:fixed;top:16px;left:16px;width:min(760px,calc(100vw - 32px));z-index:1000';
      grid.innerHTML = `
        <article class="profile-stat-card featured"><strong>128</strong><span>Best score</span></article>
        <article class="profile-stat-card"><strong>4/18</strong><span>Best figures</span></article>
      `;
      document.body.append(grid);
    }
  });

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    const layout = await page.locator('[data-test-profile-grid]').evaluateAll((grids) =>
      grids.map((grid) => {
        const gridStyle = getComputedStyle(grid);
        const card = grid.querySelector('.profile-stat-card');
        const cardStyle = getComputedStyle(card);
        return {
          gap: [gridStyle.rowGap, gridStyle.columnGap],
          alignItems: cardStyle.alignItems,
          justifyContent: cardStyle.justifyContent,
          cardGap: cardStyle.gap,
          padding: [cardStyle.paddingTop, cardStyle.paddingBottom],
          textAlignment: getComputedStyle(card.querySelector('strong')).textAlign,
        };
      }),
    );
    expect(layout[0]).toEqual(layout[1]);
    expect(layout[0]).toMatchObject({
      gap: [width < 768 ? '8px' : '12px', width < 768 ? '8px' : '12px'],
      alignItems: 'center',
      justifyContent: 'center',
      cardGap: '8px',
      padding: width < 768 ? ['11px', '19px'] : ['16px', '24px'],
      textAlignment: 'center',
    });
  }
});
