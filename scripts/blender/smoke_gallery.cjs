/** Verify the delivered gallery without a network connection; Playwright from this repo's dev deps. */
const { chromium } = require('playwright');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

(async () => {
  const folder = path.resolve(process.argv[2] || 'coach-proof');
  const manifest = JSON.parse(await fs.readFile(path.join(folder, 'manifest.json')));
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_BIN ? {executablePath: process.env.CHROMIUM_BIN} : {}),
  });
  try {
    for (const [entry, width] of [['index.html', 1280], ['ridgeglass-gallery.html', 390]]) {
      const page = await browser.newPage({viewport:{width,height:800},hasTouch:width<500});
      const pageErrors = [], remoteRequests = [];
      page.on('pageerror', e => pageErrors.push(e.message));
      page.on('request', r => { if (/^https?:/i.test(r.url())) remoteRequests.push(r.url()); });
      await page.goto(pathToFileURL(path.join(folder, entry)).href);
      const plates = page.locator('.zoom img');
      assert.equal(await plates.count(), 4);
      const dims = await plates.evaluateAll(async xs => {
        await Promise.all(xs.map(x => x.decode()));
        return xs.map(x => [x.naturalWidth, x.naturalHeight]);
      });
      assert(dims.every(([w,h]) => w>0 && h>0));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.getByRole('button',{name:'Enlarge Front quarter'}).click();
      assert.equal(await page.locator('dialog[open]').count(),1);
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('#dt').textContent(),'Rear quarter');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('#dt').textContent(),'Front quarter');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('dialog[open]').count(),0);
      const [download] = await Promise.all([
        page.waitForEvent('download'), page.getByRole('link',{name:/Download GLB/}).click()
      ]);
      assert.equal(download.suggestedFilename(), 'ridgeglass-34.glb');
      const stream=await download.createReadStream(), hash=createHash('sha256');
      for await (const chunk of stream) hash.update(chunk);
      assert.equal(hash.digest('hex'), manifest.sha256,'downloaded GLB bytes mismatch');
      assert.deepEqual(pageErrors,[]); assert.deepEqual(remoteRequests,[]);
      console.log('COACH_GALLERY_PASS',JSON.stringify({entry,width,views:dims,remoteRequests:0,errors:0,glbMatches:true}));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
