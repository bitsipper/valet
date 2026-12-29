// Updates arrive whole, and a start that fails explains itself. A mix of two versions once left the phone with a blank screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start, POSES } from './helpers.mjs';
import { fingerprint, written, shell } from './stamp.mjs';

const home = fileURLToPath(new URL('..', import.meta.url)), pose = POSES['closed, app'];
const OLD_BRAIN = 'export const connected = () => false;'; // lacks most of what app.js asks for, as a file from another version does
const visit = async app => { const context = await app.browser.newContext({ viewport: { width: pose.w, height: pose.h } }), page = await context.newPage(); return { context, page }; };
const started = page => page.waitForSelector('.hero img', { timeout: 15000 });

test('sw.js carries the fingerprint of the files it keeps', () => { assert.equal(written(), fingerprint(), 'run npm run stamp'); assert.ok(shell().includes('js/sync.js')); });
test('Every script the app loads is kept for offline use', () => {
  const kept = new Set(shell()), seen = new Set(), walk = f => { if (seen.has(f)) return; seen.add(f); assert.ok(kept.has(f), `${f} is missing from SHELL`); for (const m of readFileSync(join(home, f), 'utf8').matchAll(/(?:from |new URL\()'\.\/([\w.-]+\.js)'/g)) walk(`js/${m[1]}`); };
  walk('js/app.js'); assert.ok(seen.has('js/cutout.worker.js'));
});
test('A mix of old and new files repairs itself', async () => {
  const app = await start(), { context, page } = await visit(app); let bad = true;
  await page.route('**/js/brain.js', r => bad ? r.fulfill({ body: OLD_BRAIN, contentType: 'text/javascript' }) : r.fallback());
  await page.goto(app.url); bad = false; await started(page); assert.equal(await page.locator('#tabs button').count(), 3); await context.close(); await app.stop();
});
test('A start that keeps failing explains itself, keeps the closet, and Try Again works', async () => {
  const app = await start(), { context, page } = await visit(app); let bad = false;
  await page.route('**/js/brain.js', r => bad ? r.fulfill({ body: OLD_BRAIN, contentType: 'text/javascript' }) : r.fallback());
  await page.goto(app.url); await started(page); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'); await (await openStore(() => {})).set('items', 'mine', { name: 'Kept Shirt', category: 'top', kind: 'tee', color: '#ffffff' }); });
  bad = true; await page.reload(); await page.waitForSelector('.stuck button', { timeout: 20000 }); assert.match(await page.textContent('.stuck'), /clothes are safe/); assert.equal(await page.locator('.dock').isVisible(), false);
  const b = await page.locator('.stuck').boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= pose.w); const t = await page.locator('.stuck button').boundingBox(); assert.ok(t.height >= 44 && t.x + t.width <= pose.w - 84);
  bad = false; await page.click('.stuck button'); await started(page); await page.click('[data-tab-to=closet]'); await page.waitForSelector('.piece:has-text("Kept Shirt")'); await context.close(); await app.stop();
});
test('An update is used only once all of it has arrived', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'valet-')), put = (f, s) => writeFileSync(join(dir, f), s), get = f => readFileSync(join(dir, f), 'utf8');
  for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'css', 'fonts', 'icons', 'js']) cpSync(join(home, f), join(dir, f), { recursive: true });
  const app = await start(dir), { context, page } = await visit(app); await context.addInitScript(() => { window.valetOffline = true; });
  try {
    const names = () => page.evaluate(() => caches.keys()), one = `valet-${written()}`;
    await page.goto(app.url); await started(page); await page.waitForFunction(() => navigator.serviceWorker.controller); assert.deepEqual(await names(), [one]);
    // Half an update: a changed brain.js that the running version can't use, and one file missing.
    const sync = get('js/sync.js'); put('js/brain.js', OLD_BRAIN); put('sw.js', get('sw.js').replace(written(), 'second')); rmSync(join(dir, 'js/sync.js'));
    await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); }); await page.waitForTimeout(1500);
    await page.reload(); await started(page); assert.deepEqual(await names(), [one], 'the old version stays whole');
    // The rest arrives.
    put('js/sync.js', sync); put('js/brain.js', readFileSync(join(home, 'js/brain.js'), 'utf8')); put('js/app.js', get('js/app.js') + "\ndocument.body.dataset.version = 'second';");
    await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); }); for (let i = 0; (await names()).join() !== 'valet-second'; i++) { assert.ok(i < 150, 'the new version never took over'); await page.waitForTimeout(100); } await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    await page.reload(); await started(page); assert.equal(await page.getAttribute('body', 'data-version'), 'second');
    await context.setOffline(true); await app.stopServer(); await page.reload(); await started(page); assert.equal(await page.locator('#tabs button').count(), 3, 'opens with no connection');
  } finally { await context.close(); await app.stop(); rmSync(dir, { recursive: true, force: true }); }
});
