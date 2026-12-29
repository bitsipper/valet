// Starts the app and a phone-like browser. CHROMIUM_PATH overrides the browser that Playwright installs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const home = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };

export async function start(root = home) {
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/$/, '/index.html');
    try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  return { browser, url: `http://127.0.0.1:${server.address().port}/index.html`, stopServer: () => new Promise(r => { server.close(r); server.closeAllConnections(); }), async stop() { await browser.close(); server.close(); } };
}

// iPhone Duo poses. The first four are a Home Screen app on iOS 27.1, taken from the user's phone and published measurements:
// a strip 84px wide down the right side holds the camera, clock and battery, reported as a right inset when closed
// and as a tall top inset when open and sideways. The rest are Safari's published sizes, with no strip in the page.
export const POSES = {
  'closed, app': { w: 461, h: 678, right: 84, bottom: 34, strip: 250 },
  'closed sideways, app': { w: 678, h: 461, right: 84, bottom: 20, strip: 214 },
  'open sideways, app': { w: 951, h: 669, top: 82, bottom: 34, strip: 214 },
  'open upright, app': { w: 669, h: 951, top: 48, bottom: 34 },
  'closed, Safari': { w: 382, h: 580 },
  'closed sideways, Safari': { w: 594, h: 368 },
  'open upright, Safari': { w: 669, h: 867 },
  'open sideways, Safari': { w: 951, h: 585 },
  'side by side, Safari': { w: 385, h: 585 },
  'open sideways, app on iOS 27.2': { w: 867, h: 594, bottom: 34 },
  'ordinary iPhone': { w: 390, h: 844, top: 47, bottom: 34 },
  'small iPhone': { w: 320, h: 568 },
};

export async function open({ browser, url }, pose, { connected, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: pose.w, height: pose.h }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', ...options });
  if (connected) await context.addInitScript(() => localStorage.setItem('valet-code', 'test-only')); // shows the Gemini buttons, calls nothing
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: pose.top || 0, right: pose.right || 0, bottom: pose.bottom || 0, left: 0 } });
  await page.goto(url);
  await page.waitForSelector('.hero img');
  await page.waitForTimeout(300);
  return { page, context, cdp, errors };
}
