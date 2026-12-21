import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';

for (const width of [375, 1280]) {
  test('keyboard hints, headings and controls at ' + width + 'px', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Serve the test library on this origin to exercise the actual content security policy.
    await page.route('**/__test/axe.js', (route) =>
      route.fulfill({
        path: resolve('node_modules/axe-core/axe.min.js'),
        contentType: 'application/javascript',
      }),
    );
    await page.goto('/');
    await page.addScriptTag({ url: '/__test/axe.js' });
    async function inspect(name: string) {
      const issues = await page.evaluate(async () => {
        await document.fonts.ready;
        const { axe } = window as typeof window & { axe: typeof import('axe-core') };
        const result = await axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
          },
        });
        return result.violations.map((v) => ({
          rule: v.id,
          targets: v.nodes.map((n) => n.target),
        }));
      });
      expect.soft(issues, name).toEqual([]);
    }
    const demo = page.getByRole('button', { name: 'Open demo workspace' });
    await expect(demo).toBeVisible();
    await inspect('sign in');
    await demo.click();
    await expect(page.getByRole('article').first()).toBeVisible();
    await inspect('board');
    await page.getByRole('button', { name: 'Agenda' }).click();
    await expect(page.getByRole('article').first()).toBeVisible();
    await inspect('agenda');
    await page.getByRole('searchbox').fill('no matching task');
    await expect(page.getByText('No open tasks match')).toBeVisible();
    await inspect('empty agenda');
    await page.getByText('Clear search', { exact: true }).click();
    await page.getByRole('button', { name: 'Board', exact: true }).click();
    const grip = page.getByRole('button', { name: /^Drag / }).first();
    await grip.press('Space');
    await page.keyboard.press('ArrowRight');
    await expect(grip).toHaveAttribute('aria-pressed', 'true');
    await inspect('keyboard move');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /New task/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await inspect('editor');
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Focus', exact: true }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    await inspect('timer');
    await page.getByRole('link', { name: 'History', exact: true }).click();
    const completed = page.getByRole('button', { name: /Completed tasks/ });
    await expect(completed).toBeVisible();
    await inspect('sessions');
    await completed.click();
    await expect(completed).toHaveAttribute('aria-pressed', 'true');
    await inspect('completed tasks');
  });
}
