import { test, expect } from '@playwright/test';
import { SESSION_KEY } from '../frontend/src/auth.ts';

test('a reconnect refreshes each tab once per burst and keeps failed saves for retry', async ({
  page,
  context,
}) => {
  await page.clock.install({ time: new Date('2027-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2027-01-01T12:01:00Z'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Open demo workspace' }).click();
  await page.getByRole('link', { name: 'History' }).click();
  const other = await context.newPage();
  await other.goto('/history');
  const checkSessions = async (total: number) => {
    for (const tab of [page, other]) {
      await expect(tab.getByRole('button', { name: 'Sessions (' + total + ')' })).toBeVisible();
    }
  };
  await checkSessions(12);

  const calls = { writes: 0, tasks: 0, history: 0 };
  await context.route('**/api/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/tasks') calls.tasks++;
    if (path === '/api/pomodoro') {
      if (request.method() === 'POST') {
        // One rejected write must not prevent later records from syncing.
        calls.writes++;
        if (calls.writes === 1) return route.abort();
      } else calls.history++;
    }
    return route.continue();
  });
  await page.evaluate((sessionKey) => {
    const { timerScope } = JSON.parse(localStorage[sessionKey]).user;
    const prefix = 'tasktrackr:pending:' + timerScope + ':';
    for (let i = 1; i <= 5; i++) {
      const start = Date.now() - i * 60_000;
      const key = 'work-' + start;
      localStorage.setItem(
        prefix + key,
        JSON.stringify({
          timer_scope: timerScope,
          client_id: key,
          task_id: null,
          session_type: 'work',
          duration_minutes: 1,
          completed: true,
          started_at: new Date(start).toISOString(),
          ended_at: new Date(start + 60_000).toISOString(),
        }),
      );
    }
    window.dispatchEvent(new Event('online'));
  }, SESSION_KEY);
  await expect(page.getByRole('alert')).toContainText('waiting to sync');
  await page.clock.runFor(500);
  await checkSessions(16);
  expect(calls).toEqual({ writes: 5, tasks: 2, history: 2 });

  await page.getByRole('button', { name: 'Retry now' }).click();
  for (const tab of [page, other]) await expect(tab.getByRole('alert')).toHaveCount(0);
  await page.clock.runFor(500);
  await checkSessions(17);
  expect(calls).toEqual({ writes: 6, tasks: 4, history: 4 });
});
