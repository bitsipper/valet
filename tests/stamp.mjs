// Fingerprints the files the phone keeps, so every change to them is a new version. npm run stamp writes it into sw.js.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const at = path => fileURLToPath(new URL(`../${path}`, import.meta.url)), sw = () => readFileSync(at('sw.js'), 'utf8');
export const shell = () => new Function(`return ${/const SHELL = (\[.*\]);/.exec(sw())[1]}`)().map(p => p === './' ? 'index.html' : p);
export const written = () => /const VERSION = '([^']*)'/.exec(sw())[1];
export function fingerprint() {
  const hash = createHash('sha256').update(sw().replace(/const VERSION = '[^']*'/, ''));
  for (const p of shell()) hash.update(p).update(readFileSync(at(p)));
  return hash.digest('hex').slice(0, 12);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const v = fingerprint(); writeFileSync(at('sw.js'), sw().replace(/const VERSION = '[^']*'/, `const VERSION = '${v}'`)); console.log(v); }
