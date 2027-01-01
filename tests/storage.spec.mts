import { test, expect, type Page } from '@playwright/test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createApp } from '../backend/src/app.js';
import { openDatabase } from '../backend/src/db.js';

function countSessionWrites(page: Page) {
  let writes = 0;
  page.on('request', (req) => {
    if (req.url().endsWith('/api/pomodoro') && req.method() === 'POST') writes++;
  });
  return () => writes;
}

const transitions = ['sign out', 'reload', 'reconnect', 'manual retry'] as const;
for (const transition of transitions) {
  test(`a fresh database inherits no timer or pending saves on ${transition}`, async ({ page }) => {
    await checkDatabaseSwap(page, transition);
  });
}

async function checkDatabaseSwap(page: Page, transition: (typeof transitions)[number]) {
  // Keep one browser origin while replacing the disposable API behind it.
  const runs = [openDatabase(':memory:'), openDatabase(':memory:')];
  const secret = 'shared-test-only-secret-for-both-databases';
  const apps = runs.map((db) => createApp({ db, secret, quiet: true }));
  let active = 0;
  const server = createServer((req, res) => apps[active](req, res)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a local TCP listener');
    const origin = 'http://127.0.0.1:' + address.port;
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const account = { name: 'Reader', email: 'reader@example.test', password: 'temporary-browser-test' };
    const signIn = async (register: boolean) => {
      await page.goto(origin + (register ? '/register' : '/login'));
      if (register) await page.getByLabel('Name', { exact: true }).fill(account.name);
      await page.getByLabel('Email').fill(account.email);
      await page.getByLabel('Password').fill(account.password);
      await button(register ? 'Create account' : 'Sign in').click();
      await page.getByRole('link', { name: 'Focus', exact: true }).click();
      expect(await page.evaluate(() => JSON.parse(localStorage.user).id)).toBe(1);
    };
    const signOut = async () => {
      await button('Sign out').click();
      await expect(button('Sign in')).toBeVisible();
    };
    const saved = () => page.evaluate(() =>
      Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('tasktrackr:'))),
    );
    await signIn(true);
    await page.route('**/api/pomodoro', (route) => route.abort(), { times: 1 });
    await button('Start').click();
    await button('Skip phase').click();
    await expect(page.getByRole('alert')).toContainText('waiting to sync');
    await button('Start').click();
    await button('Pause').click();
    const prior = await saved();
    expect(Object.keys(prior).filter((key) => key.startsWith('tasktrackr:pending:'))).toHaveLength(1);

    const writes = countSessionWrites(page);
    if (transition === 'sign out') await signOut();
    if (transition === 'reconnect') {
      await page.route('**/api/**', (route) => route.abort());
      await page.reload();
      await expect(button('Resume')).toBeVisible();
      await expect(button('Retry now')).toBeVisible();
      await page.unroute('**/api/**');
    }
    active = 1;
    // Match even the email and password. Only a fresh sign-in can switch workspaces.
    const replacement = await page.request.post(origin + '/api/auth/register', { data: account });
    expect(replacement.status()).toBe(201);
    expect((await replacement.json()).data.user.id).toBe(1);
    if (transition === 'reload') await page.reload();
    if (transition === 'reconnect') await page.evaluate(() => window.dispatchEvent(new Event('online')));
    if (transition === 'manual retry') await button('Retry now').click();
    await expect(button('Sign in')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
    expect(await saved()).toEqual(prior);
    await signIn(false);
    await expect(page.getByRole('timer')).toHaveText('25:00');
    await expect(button('Start')).toBeVisible();
    expect(writes()).toBe(0);
    expect(await saved()).toEqual(prior);
    await signOut();

    // Returning to the original account must still resume and retry its own save.
    active = 0;
    await signIn(false);
    await expect(button('Resume')).toBeVisible();
    await expect(button('Short break')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () =>
      Object.keys(await saved()).filter((key) => key.startsWith('tasktrackr:pending:')),
    ).toHaveLength(0);
    expect(writes()).toBe(1);
    expect(runs[0].get('SELECT COUNT(*) AS n FROM pomodoro_sessions')?.n).toBe(1);
    expect(runs[1].get('SELECT COUNT(*) AS n FROM pomodoro_sessions')?.n).toBe(0);
  } finally {
    server.close();
    server.closeAllConnections();
    runs.forEach((db) => db.close());
  }
}

test('a valid session cannot claim a different cached workspace', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open demo workspace' }).click();
  await page.getByRole('link', { name: 'Focus', exact: true }).click();
  const key = await page.evaluate(() => {
    const user = JSON.parse(localStorage.user);
    const first = user.timerScope.startsWith('0') ? '1' : '0';
    user.timerScope = first + user.timerScope.slice(1);
    localStorage.user = JSON.stringify(user);
    const key = 'tasktrackr:pending:' + user.timerScope + ':work-1';
    localStorage.setItem(key, '{}');
    return key;
  });
  const writes = countSessionWrites(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(writes()).toBe(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe('{}');
});

test('a current token upgrades an old profile without claiming numeric timer data', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open demo workspace' }).click();
  await page.getByRole('link', { name: 'Focus', exact: true }).click();
  const legacy = await page.evaluate(() => {
    const { id, name, email } = JSON.parse(localStorage.user);
    localStorage.user = JSON.stringify({ id, name, email });
    const old = {
      'tasktrackr:timer': '{"phase":"long_break"}',
      ['tasktrackr:timer:' + id]: '{"phase":"short_break"}',
      ['tasktrackr:pending:' + id + ':work-1']: '{"session_type":"work"}',
    };
    for (const [key, value] of Object.entries(old)) localStorage.setItem(key, value);
    return old;
  });
  const writes = countSessionWrites(page);
  await page.route('**/api/auth/me', (route) => route.abort(), { times: 1 });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByRole('timer')).toHaveText('25:00');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  expect(writes()).toBe(0);
  const current = await page.evaluate(() => ({ ...localStorage }));
  expect(current).toMatchObject(legacy);
  expect(JSON.parse(current.user).timerScope).toBeTruthy();

  // An already scoped timer remains usable when the API cannot be reached.
  await page.route('**/api/**', (route) => route.abort());
  await page.reload();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.getByRole('button', { name: 'Skip phase' }).click();
  await expect(page.getByRole('button', { name: 'Retry now' })).toBeVisible();
  expect(writes()).toBe(0);
  await page.unroute('**/api/**');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByRole('button', { name: 'Retry now' })).toHaveCount(0);
  expect(writes()).toBe(1);
  expect(await page.evaluate(() => ({ ...localStorage }))).toMatchObject(legacy);
});

test('an expired legacy sign-in returns to login and leaves old saves alone', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.user = JSON.stringify({ id: 1, name: 'Reader', email: 'reader@example.test' });
    localStorage.token = 'expired-test-session';
    localStorage.setItem('tasktrackr:pending:1:work-1', 'old save');
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('tasktrackr:pending:1:work-1'))).toBe('old save');
});
