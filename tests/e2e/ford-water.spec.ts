import { expect, test } from '@playwright/test';

test('wading HUD reads measured water and disappears on dry land', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('btn-mission-cargo').click({ timeout: 75_000 });
  await expect(page.getByTestId('gameplay-hud')).toBeVisible();
  const depth = page.getByTestId('hud-ford-depth');
  await expect(depth).toHaveCount(0); // dry Baltal depot

  await page.evaluate(() => {
    const api = window.__DEADLY_ROADS_DEBUG__!;
    api.setGraphicsPreset('Low');
    api.placeVehicleForTest('seg-main-01', 0.6175);
    api.advanceSimulationForTest(1.5); // settle onto the submerged roadbed
  });
  await expect(depth).toBeVisible();
  await expect(depth).toBeInViewport();
  await expect(depth.getByText(/^[34]\d cm$/)).toBeVisible(); // one of the two authored, shallow fords
  const sampled = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot().vehicle.waterImmersionM);
  expect(sampled).toBeGreaterThan(0.30);
  expect(sampled).toBeLessThan(0.50);

  await page.evaluate(() => {
    const api = window.__DEADLY_ROADS_DEBUG__!;
    api.placeVehicleForTest('seg-main-01', 0.54);
    api.advanceSimulationForTest(0.5);
  });
  await expect(depth).toHaveCount(0);
  expect(await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot().vehicle.waterImmersionM)).toBe(0);
});
