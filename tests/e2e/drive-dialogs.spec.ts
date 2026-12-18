import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('Escape dismisses a driving dialog without leaving the truck frozen', async ({ page }, info) => {
  test.skip(info.project.name.includes('mobile'), 'Physical keyboard regression');
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  // A menu dialog has no underlying drive to resume.
  await page.getByTestId('btn-open-settings').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('btn-continue')).toBeVisible();
  await page.getByTestId('btn-continue').click();

  for (const dialog of ['settings', 'garage'] as const) {
    await page.getByTestId(`hud-${dialog}-btn`).click();
    await expect(page.getByTestId(`${dialog}-modal`)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(`${dialog}-modal`)).toHaveCount(0);
    await expect(page.getByTestId('gameplay-hud')).toBeVisible();

    // A real C press changes camera only after the live, unpaused game polls it.
    // advanceSimulationForTest would force a paused game to tick and hide the bug.
    const camera = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot().cameraMode);
    await page.keyboard.press('c');
    await expect.poll(() => page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot().cameraMode))
      .not.toBe(camera);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('btn-continue')).toBeVisible();
});
