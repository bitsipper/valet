// Takes pictures of a screen in each iPhone Duo pose, with the camera and clock strip drawn on top as the phone shows it.
// npm run shots -- today|closet|trips [light|dark] [part of a pose name]. Pictures go to shots/, which git ignores.
import { mkdir } from 'node:fs/promises';
import { start, open, POSES } from './helpers.mjs';

const [tab = 'today', colorScheme = 'light', only = ''] = process.argv.slice(2);
await mkdir('shots', { recursive: true });
const app = await start();
try {
  for (const [name, pose] of Object.entries(POSES)) {
    if (!name.includes(only)) continue;
    const { page, context, errors } = await open(app, pose, { connected: true, colorScheme, deviceScaleFactor: 2 });
    if (tab !== 'today') await page.click(`[data-tab-to=${tab}]`);
    if (pose.strip) await page.evaluate(end => {
      const add = css => document.body.appendChild(Object.assign(document.createElement('div'), { style: `position:fixed;z-index:99;pointer-events:none;${css}` }));
      add(`right:22px;top:25px;width:38px;height:${end - 130}px;border-radius:20px;background:#000`);
      add(`right:10px;top:${end - 92}px;width:62px;height:90px;border-radius:12px;font:700 18px/90px system-ui;text-align:center;border:1px dashed #0005`).textContent = '11:59';
    }, pose.strip);
    await page.waitForTimeout(400);
    const file = `shots/${tab}-${colorScheme}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
    await page.screenshot({ path: file }); console.log(file, errors.join(' '));
    await context.close();
  }
} finally { await app.stop(); }
