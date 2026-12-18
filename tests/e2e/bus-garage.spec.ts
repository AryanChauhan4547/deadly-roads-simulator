import { expect, test } from '@playwright/test';

test('buys coach seat bolsters with game credits and keeps them after reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const garage = page.getByTestId('btn-open-garage');
  const kit = page.getByTestId('garage-upgrade-coach_seat_bolsters');
  const install = page.getByTestId('garage-install-coach_seat_bolsters');
  const credits = page.getByTestId('garage-credits');

  await page.goto('/');
  await garage.click();
  await expect(kit).toHaveCount(0);
  await page.getByTestId('garage-select-himachal-sherpa-420').click();
  await expect(kit).toContainText(/1,?050 CR/);
  await expect(kit).toContainText('25% less comfort loss from body roll/pitch');
  await install.click();
  await expect(credits).toHaveText(/1,?450 CR/);
  await expect(install).toBeDisabled();
  await page.getByTestId('garage-select-garuda-k650').click();
  await expect(kit).toHaveCount(0);
  await page.getByTestId('garage-select-himachal-sherpa-420').click();
  await expect(install).toHaveText('Equipped');

  // Wait for the app's own durable write, rather than setting storage or sleeping.
  await expect.poll(() => page.evaluate(() => new Promise<number | undefined>((resolve, reject) => {
    const request = indexedDB.open('deadly-roads-db');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('saves').objectStore('saves').get('primary-save');
      read.onsuccess = () => {
        resolve(read.result?.selectedVehicleId === 'himachal-sherpa-420' ? read.result?.credits : undefined);
        db.close();
      };
      read.onerror = () => { db.close(); reject(read.error); };
    };
  }))).toBe(1450);
  await page.reload();
  await garage.click();
  await expect(credits).toHaveText(/1,?450 CR/);
  await expect(install).toHaveText('Equipped');
  await expect(install).toBeDisabled();
  await expect(kit).toContainText('INSTALLED');
  expect(errors).toEqual([]);
});
