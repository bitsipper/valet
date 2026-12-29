// Turns the real migrations into the dev copy's: the same SQL, on tables, functions, policies and a bucket of its own.
// So every database change is tried in the dev copy first, from the very file that later runs for real.
//   node supabase/dev-copy.mjs supabase/migrations/0003_name.sql
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export function devSql(sql) {
  const out = sql.replace(/^\s*--.*$/gm, '').replace(/ -- .*$/gm, '')
    .replace(/\b(public|private)\.(\w+)/g, '$1.dev_$2').replace(/\bindex (\w+) on\b/g, 'index dev_$1 on')
    .replace(/'photos'/g, "'photos-dev'").replace(/create policy "/g, 'create policy "dev ').replace(/= 'owner'/g, "= 'dev-owner'");
  const real = out.match(/\b(?:public|private)\.(?!dev_)\w+|'photos'|\b(?:drop|truncate|delete from)\b.*/gi);
  if (real) throw new Error(`This would touch the real closet, or removes something. Write it by hand: ${real.join(', ')}`);
  return out.replace(/\n{2,}/g, '\n').trim() + '\n';
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(process.argv.slice(2).map(f => devSql(readFileSync(f, 'utf8'))).join('\n'));
