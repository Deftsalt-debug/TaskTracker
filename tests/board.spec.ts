import { test, expect, type Page } from '@playwright/test';
import { SESSION_KEY } from '../frontend/src/auth.ts';

const title = 'Submit operating systems lab report';
const enter = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open demo workspace' }).click();
  await expect(page.getByRole('article', { name: title })).toBeVisible();
};
const fits = async (page: Page) => {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
};

test('keyboard editor returns focus and keeps the draft after a failed write', async ({ page }) => {
  await enter(page);
  const opener = page.getByRole('button', { name: /New task/ });
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Task title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await page.keyboard.press('n');
  await dialog.getByLabel('Task title').fill('Review the lecture');
  await dialog.getByLabel('Description').fill('Queue example');
  await dialog.getByLabel('Focus sessions').fill('0');
  await page.route(
    '**/api/tasks',
    (route) => route.fulfill({ status: 503, json: { message: 'Try again shortly' } }),
    { times: 1 },
  );
  await dialog.getByText('Create task').click();
  await expect(dialog.getByRole('alert')).toHaveText('Try again shortly');
  await expect(dialog.getByLabel('Task title')).toHaveValue('Review the lecture');
  await dialog.getByText('Create task').click();
  const card = page.getByRole('article', { name: 'Review the lecture' });
  await expect(card).toBeVisible();
  await card.getByLabel('Edit Review').click();
  await expect(dialog.getByLabel('Focus sessions')).toHaveValue('0');
  await dialog.getByLabel('Task title').fill('Review the lecture tomorrow');
  await dialog.getByText('Save changes').click();
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('queue example');
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await card.getByLabel('Complete Review').click();
  await expect(
    page.getByRole('region', { name: 'Completed' }).getByText('Review the lecture tomorrow'),
  ).toBeVisible();
  await card.getByRole('button', { name: 'Reopen', exact: true }).click();
  await expect(card.getByRole('combobox')).toHaveValue('in_progress');
  await card.getByLabel('Delete Review').click();
  await card.getByRole('button', { name: 'Keep' }).click();
  await card.getByLabel('Delete Review').click();
  await card.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('article', { name: title })).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('keyboard drag changes columns and persists', async ({ page }) => {
  await enter(page);
  const grip = page.getByRole('button', { name: 'Drag ' + title });
  await grip.focus();
  await page.keyboard.press('Space');
  await expect(grip).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('region', { name: 'Upcoming' })).toHaveClass(/over/);
  const response = page.waitForResponse((r) => r.request().method() === 'PUT');
  await page.keyboard.press('Space');
  expect((await response).ok()).toBeTruthy();
  await page.reload();
  await expect(
    page.getByRole('region', { name: 'Upcoming' }).getByRole('article', { name: title }),
  ).toBeVisible();
});

test('a running timer updates the countdown without refreshing the board until midnight', async ({
  page,
}) => {
  const midnight = await page.evaluate(() => new Date(2027, 0, 2).getTime());
  await page.clock.install({ time: midnight - 60_000 });
  await page.clock.pauseAt(midnight - 3_000);
  await enter(page);
  await page.getByRole('article', { name: title }).getByText('Focus').click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('link', { name: 'Tasks', exact: true }).click();
  const date = page.locator('.board-tools .dateline');
  await expect(date).toBeVisible();
  const yesterday = await date.innerText();
  await expect(page).toHaveTitle('25:00 · Focus · TaskTrackr');

  // Count board date formatting, including work React discards before updating the DOM.
  const readCounts = await page.evaluateHandle(() => {
    let dates = 0;
    let titles = 0;
    const format = Date.prototype.toLocaleDateString;
    Date.prototype.toLocaleDateString = function (...args: Parameters<typeof format>) {
      dates++;
      return format.apply(this, args);
    };
    const observer = new MutationObserver((changes) => (titles += changes.length));
    observer.observe(document.querySelector('title')!, { childList: true });
    return () => ({ dates, titles });
  });
  await page.clock.runFor(1_000);
  await expect(page).toHaveTitle('24:59 · Focus · TaskTrackr');
  await expect(page.getByRole('link', { name: 'Focus timer, 24:59 left' })).toBeVisible();
  expect(await readCounts.evaluate((read) => read())).toEqual({ dates: 0, titles: 1 });

  await page.clock.runFor(2_000);
  await expect(date).not.toHaveText(yesterday);
  await page.getByRole('link', { name: 'Focus', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText('24:57');
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page).toHaveTitle('TaskTrackr');
  await page.clock.runFor(1_000);
  await expect(page.getByRole('timer')).toHaveText('24:57');
});

test('a timer resumes after refresh and a failed completion sync credits one session', async ({
  page,
}) => {
  await enter(page);
  await page.getByRole('article', { name: title }).getByText('Focus').click();
  await page.getByText('Session lengths').click();
  await page.getByRole('spinbutton', { name: 'Focus' }).fill('1');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('timer')).toHaveText(/^(01:00|00:5\d)$/);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.route('**/api/pomodoro', (route) => route.abort(), { times: 1 });
  // Simulate reopening the tab just after the deadline without waiting a real minute.
  await page.evaluate((sessionKey) => {
    const key = 'tasktrackr:timer:' + JSON.parse(localStorage[sessionKey]).user.timerScope;
    const timer = JSON.parse(localStorage[key]);
    localStorage[key] = JSON.stringify({
      ...timer,
      startedAt: Date.now() - 61_000,
      endsAt: Date.now() - 1000,
    });
  }, SESSION_KEY);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('waiting to sync');
  await expect(page.getByRole('button', { name: 'Short break' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // A second tab returns to a restored break and replays the pending write.
  const other = await page.context().newPage();
  await other.goto('/history');
  await expect(other.getByRole('button', { name: 'Sessions (13)' })).toBeVisible();
  await expect(other.getByRole('article').first()).toContainText('1 min');
  await expect(page.getByText('3 of 4 sessions')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('button', { name: 'Sessions (13)' })).toBeVisible();
  await page.getByRole('button', { name: 'Completed tasks (3)' }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
});

test('signing out updates other tabs and a different account gets a fresh timer', async ({ page }) => {
  await enter(page);
  const other = await page.context().newPage();
  await other.goto('/focus');
  await expect(other.getByRole('timer')).toHaveText('25:00');
  await page.getByRole('article', { name: title }).getByText('Focus').click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(other.getByRole('button', { name: 'Pause' })).toBeVisible();
  await other.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Test reader');
  await page.getByLabel('Email').fill('reader-' + Date.now() + '@example.test');
  await page.getByLabel('Password').fill('temporary-browser-test');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('link', { name: 'Focus', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText('25:00');
  await expect(page.getByRole('combobox')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('button', { name: 'Sessions (0)' })).toBeVisible();
});

test.describe('touch and reduced motion', () => {
  test.use({ hasTouch: true, reducedMotion: 'reduce', viewport: { width: 320, height: 740 } });
  test('filtering, direct moves and resizing preserve access to all columns', async ({ page }) => {
    await page.goto('/');
    await fits(page);
    await page.getByText('Open demo workspace').tap();
    const filters = page.getByRole('group', { name: 'Filter by column' });
    await filters.getByText('Priority').tap();
    await fits(page);
    const card = page.getByRole('article', { name: title });
    await card.getByRole('combobox').selectOption('upcoming');
    await expect(card).toHaveCount(0);
    await filters.getByText('Upcoming').tap();
    await expect(card).toBeVisible();
    await card.getByLabel('Edit ' + title).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await fits(page);
    await page.getByRole('button', { name: 'Cancel' }).tap();
    await page.setViewportSize({ width: 1440, height: 900 });
    await filters.getByText('All', { exact: true }).click();
    await expect(page.getByRole('region')).toHaveCount(4);
    for (const width of [320, 375, 810, 1440]) {
      await page.setViewportSize({ width, height: 804 });
      for (const name of ['Tasks', 'Focus', 'History']) {
        await page.getByRole('link', { name, exact: true }).tap();
        await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
        await fits(page);
      }
    }
  });
});

test('an interrupted pointer move rolls back and the next drop can succeed', async ({ page }) => {
  await enter(page);
  const card = page.getByRole('article', { name: title });
  const grip = card.getByRole('button', { name: 'Drag ' + title });
  const destination = page.getByRole('region', { name: 'In progress' });
  const move = async () => {
    const from = await grip.boundingBox();
    const to = await destination.boundingBox();
    if (!from || !to) throw Error('Missing drag target');
    await page.mouse.move(from.x + 10, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(from.x + 25, from.y + 10);
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
    await expect(destination).toHaveClass(/over/);
    await page.mouse.up();
  };
  await page.route('**/api/tasks/*', (route) => route.abort(), { times: 1 });
  await move();
  await expect(page.getByText(/Cannot reach the server/)).toBeVisible();
  await expect(card.getByRole('combobox')).toHaveValue('priority');
  await move();
  await expect(destination.getByRole('article', { name: title })).toHaveAttribute('aria-busy', 'false');
  await page.reload();
  await expect(card.getByRole('combobox')).toHaveValue('in_progress');
});

test('rapid keyboard moves cancel cleanly and return focus after a failed and successful save', async ({
  page,
}) => {
  await enter(page);
  const grip = page.getByRole('button', { name: 'Drag ' + title });
  const upcoming = page.getByRole('region', { name: 'Upcoming' });
  const card = page.getByRole('article', { name: title });
  const place = card.getByRole('combobox');
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.keyboard.press(key);
  };
  await grip.focus();
  await press('Space', 'ArrowLeft', 'ArrowRight', 'ArrowDown');
  await expect(card.getByRole('status')).toContainText('Move to In progress');
  await press('ArrowUp', 'Escape');
  await expect(grip).toHaveAttribute('aria-pressed', 'false');
  await expect(place).toHaveValue('priority');
  await press('Enter', 'ArrowRight', 'Tab');
  await expect(upcoming).not.toHaveClass(/over/);
  await expect(place).toHaveValue('priority');

  await page.route('**/api/tasks/*', (route) => route.abort(), { times: 1 });
  await grip.focus();
  await press('Enter', 'ArrowRight', 'Enter');
  await expect(page.getByText(/Cannot reach the server/)).toBeVisible();
  await expect(place).toHaveValue('priority');
  await expect(grip).toBeFocused();
  await press('Space', 'ArrowRight', 'Space');
  await expect(place).toHaveValue('upcoming');
  await expect(card).toHaveAttribute('aria-busy', 'false');
  await expect(grip).toBeFocused();
  await page.setViewportSize({ width: 375, height: 800 });
  const filters = page.getByRole('group', { name: 'Filter by column' });
  const filter = filters.getByText('Upcoming');
  await filter.click();
  await grip.focus();
  await press('Space', 'ArrowRight', 'Space');
  await expect(card).toHaveCount(0);
  await expect(filter).toBeFocused();
  await filters.getByText('In progress').click();
  await expect(place).toHaveValue('in_progress');
});
