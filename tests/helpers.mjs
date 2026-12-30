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

// Stands in for Open-Meteo. `sky.on(date)` gives { temp, rain } for a day, `sky.usual` is what past years show, `sky.down` fails every call.
export const CITIES = [
  { name: 'Denver', admin1: 'Colorado', country: 'United States', country_code: 'US', latitude: 39.74, longitude: -104.98, timezone: 'America/Denver', population: 715522 },
  { name: 'Seattle', admin1: 'Washington', country: 'United States', country_code: 'US', latitude: 47.61, longitude: -122.33, timezone: 'America/Los_Angeles', population: 737015 },
  { name: 'Lisbon', country: 'Portugal', country_code: 'PT', latitude: 38.72, longitude: -9.14, timezone: 'Europe/Lisbon', population: 517802 },
];
export const mild = () => ({ on: () => ({ temp: 58, rain: 0 }), usual: 58, down: false, calls: [] });
export async function meteo(context, sky) {
  await context.route(/open-meteo\.com/, route => {
    const url = new URL(route.request().url()), q = url.searchParams; sky.calls?.push(url); if (sky.down) return route.abort();
    const json = body => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (url.hostname.startsWith('geocoding')) return json({ results: CITIES.filter(c => c.name.toLowerCase().startsWith(q.get('name').split(',')[0].trim().toLowerCase())) });
    if (q.has('current')) return json({ current: { apparent_temperature: sky.here ?? 50 } });
    const past = url.hostname.startsWith('archive'), hourly = { time: [], apparent_temperature: [], ...(past ? {} : { precipitation_probability: [] }) };
    for (let d = new Date(q.get('start_date') + 'T12:00Z'), end = q.get('end_date'); d.toISOString().slice(0, 10) <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      const day = d.toISOString().slice(0, 10), w = past ? { temp: sky.usual } : sky.on(day);
      for (let h = 0; h < 24; h++) { hourly.time.push(`${day}T${String(h).padStart(2, '0')}:00`); hourly.apparent_temperature.push(h < 8 || h > 20 ? w.temp - 30 : w.temp); if (!past) hourly.precipitation_probability.push(h === 14 ? w.rain || 0 : 0); }
    }
    return json({ hourly });
  });
}

export async function open({ browser, url }, pose, { connected, sky = mild(), now, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: pose.w, height: pose.h }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', ...options });
  await meteo(context, sky); if (now) await context.clock.setFixedTime(new Date(now));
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
