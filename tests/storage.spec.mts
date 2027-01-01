import { test, expect, type Page } from '@playwright/test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createApp } from '../backend/src/app.js';
import { openDatabase } from '../backend/src/db.js';

// Pin the versioned storage contract independently of the running client.
const SESSION_KEY = 'tasktrackr:auth:v2';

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
      expect(await page.evaluate((key) => JSON.parse(localStorage[key]).user.id, SESSION_KEY)).toBe(1);
    };
    const signOut = async () => {
      await button('Sign out').click();
      await expect(button('Sign in')).toBeVisible();
    };
    const saved = () => page.evaluate(() => Object.fromEntries(
      Object.entries(localStorage).filter(([key]) => /^tasktrackr:(timer|pending):/.test(key)),
    ));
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
    expect(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).toBeNull();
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
  const key = await page.evaluate((sessionKey) => {
    const session = JSON.parse(localStorage[sessionKey]);
    const { user } = session;
    const first = user.timerScope.startsWith('0') ? '1' : '0';
    user.timerScope = first + user.timerScope.slice(1);
    localStorage[sessionKey] = JSON.stringify(session);
    const key = 'tasktrackr:pending:' + user.timerScope + ':work-1';
    localStorage.setItem(key, '{}');
    return key;
  }, SESSION_KEY);
  const writes = countSessionWrites(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(writes()).toBe(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe('{}');
});

test('new tabs isolate sign-ins from old tabs and only sync their own offline work', async ({ page, context }) => {
  // Leave a page on the same origin with the previous release's storage contract.
  const old = await context.newPage();
  await old.goto('/health');
  const legacy = await old.evaluate(() => {
    const records = {
      token: 'previous-release-session',
      user: JSON.stringify({ id: 1, name: 'Reader', email: 'reader@example.test' }),
      'tasktrackr:timer': '{"phase":"long_break"}',
      'tasktrackr:timer:1': '{"phase":"short_break"}',
      'tasktrackr:pending:1:work-1': '{"session_type":"work"}',
    };
    for (const [key, value] of Object.entries(records)) localStorage.setItem(key, value);
    return records;
  });
  const writes = countSessionWrites(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Open demo workspace' }).click();
  await page.getByRole('link', { name: 'Focus', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText('25:00');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  expect(writes()).toBe(0);
  expect(await old.evaluate(() => ({ ...localStorage }))).toMatchObject(legacy);
  // A sign-out from an older tab cannot replace or clear a current session.
  await old.evaluate(() => {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
  });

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
  for (const [key, value] of Object.entries(legacy)) {
    if (key.startsWith('tasktrackr:')) {
      expect(await old.evaluate((key) => localStorage.getItem(key), key)).toBe(value);
    }
  }
});

test('an old browser sign-in is asked to refresh before opening a timer', async ({ page }) => {
  await page.goto('/');
  // Send the previous demo request, which declared no support for scoped timers.
  await page.route('**/api/auth/demo', (route) => route.continue({ postData: '{}' }));
  await page.getByRole('button', { name: 'Open demo workspace' }).click();
  await expect(page.getByRole('alert')).toContainText('Refresh this tab');
  await expect(page.getByRole('timer')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).toBeNull();
});

test('a queue key alone cannot establish ownership of an unscoped save', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open demo workspace' }).click();
  await page.getByRole('link', { name: 'Focus', exact: true }).click();
  const key = await page.evaluate((sessionKey) => {
    const { user } = JSON.parse(localStorage[sessionKey]);
    const key = 'tasktrackr:pending:' + user.timerScope + ':work-1';
    localStorage.setItem(key, JSON.stringify({
      client_id: 'work-1',
      session_type: 'work',
      duration_minutes: 25,
      started_at: '2026-03-01T11:00:00Z',
    }));
    return key;
  }, SESSION_KEY);
  const writes = countSessionWrites(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Retry now' })).toBeVisible();
  expect(writes()).toBe(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBeTruthy();
});
