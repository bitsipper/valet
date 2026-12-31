// Makes the key pair for the morning notification, once: node supabase/push-key.mjs ~/valet-push-key.env
// The file it writes holds the secret, so it must be outside the repo and is never shown here. Then:
//   supabase secrets set --env-file ~/valet-push-key.env      or paste the part after "=" under Edge Functions, Secrets, as VALET_PUSH_KEY
// and delete the file. A new key later means that every phone has to turn the notification on again, which js/bell.js does by itself when Valet is opened.
import { writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const to = process.argv[2] && resolve(process.argv[2]), repo = dirname(dirname(fileURLToPath(import.meta.url)));
if (!to || to === repo || to.startsWith(repo + sep)) { console.error('Say where to write the key: a new file outside this repo, such as ~/valet-push-key.env'); process.exit(1); }
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const shown = Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url'), { d } = await crypto.subtle.exportKey('jwk', privateKey);
try { writeFileSync(to, `VALET_PUSH_KEY=${shown}.${d}\n`, { mode: 0o600, flag: 'wx' }); } catch (e) { console.error(e.code === 'EEXIST' ? 'That file is already there. Nothing was changed.' : `The file couldn't be written (${e.code}).`); process.exit(1); }
console.log(`Written. The public half, which is no secret: ${shown}`);
