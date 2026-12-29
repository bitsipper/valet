# Valet

A personal closet web app for one user, used from an iPhone Home Screen. Photograph clothes, get outfits for the weather and the day, pack the smallest bag for a trip. Static files, no build step, plus one Supabase Edge Function that talks to Gemini.

This repo is public. Never commit photos of the user's clothes, the access code, API keys or personal details, in code or in these files.

@SPEC.md
@PROGRESS.md

Decisions and dead ends are in DECISIONS.md. Read recent entries at the start of a session. SPEC.md is the only plan: what to build, in which order. PROGRESS.md is where things stand. New requests become numbered items in SPEC.md, with the user's approval, never a new planning file.

## Structure

| Path | Job |
| --- | --- |
| `index.html`, `css/app.css` | Page shell and all styles |
| `js/app.js` | State (`S`), screens, sheets, events. The only file that touches the page |
| `js/engine.js` | Outfit scoring, outfit reason text, trip packing. Pure functions |
| `js/color.js` | OKLCH conversion, color names and families, paper color. Pure functions |
| `js/filter.js` | Closet filters by category, brand and color. Pure functions |
| `js/cutout.js`, `js/cutout.worker.js` | Photo cleanup. The model runs in a worker |
| `js/brain.js` | Calls to the server function: tag, studio, lookup, page, photo, style |
| `js/store.js` | IndexedDB: `items`, `wears`, `trips`, `settings`, `photos`, plus `outbox` (changes not in the cloud yet) and `meta` |
| `js/place.js` | Decides from the web address whether this is the real app or the dev copy, and which tables, bucket and function go with it |
| `js/account.js` | The owner's sign-in, through Supabase Auth with plain fetch |
| `js/sync.js` | Keeps the phone and the cloud copy the same. The phone always works alone |
| `js/art.js`, `js/samples.js` | Drawn garments and the sample closet |
| `model/` | ONNX Runtime Web and the U2-Net model. Vendored, don't edit |
| `sw.js` | Offline support. Lists every file in the app shell, and keeps each version whole |
| `index.html` | Also holds the small script that explains and repairs a failed start. It must not depend on any other file |
| `tests/` | Logic, browser and database tests. `helpers.mjs` holds every iPhone Duo size, with its strip. `cloud.mjs` is a stand-in for the Supabase project |
| `supabase/functions/valet/` | `index.ts` (Gemini, access, caps), `products.ts` (reads store pages safely), `accounts.ts` (one owner), `place.ts` (real or dev) |
| `supabase/migrations/` | Database, photo bucket and row level security |
| `supabase/dev-copy.mjs` | Turns a migration into the dev copy's version of it |
| `vercel.json` | Hosting settings for the dev copy: plain files, no build |

## Conventions the code follows

- Plain ES modules, no framework, no dependencies in the app (Playwright is for tests only), 2-space indent, single quotes, semicolons.
- Screens are template strings. Buttons carry `data-do="name"` and are handled by the `DO` table in `js/app.js`.
- Text from people, Gemini or files goes through `esc()` or `textContent`. Never into HTML raw.
- Gemini output is validated in `clean()` and `styleMe()` in `js/brain.js` before use.
- Writes go through `write()`, which waits for storage and shows a message when saving fails.
- Every Gemini feature has an on-phone fallback. The app must work with no account and no access code.
- Every change goes through `store.set`, `remove`, `savePhoto` or `dropPhoto`, which also queue it for the cloud. Never write to IndexedDB another way.
- An outfit needs a top and a bottom. Shoes and a layer are optional, so code must cope with neither.
- A picture from a store is used as it is. Nothing is redrawn unless the user asks.
- The interface is black and white. Color comes from the clothes and `paperFor()`. No brand color.
- Title case for buttons, sentence case elsewhere, plain words, no em dashes. Touch targets are at least 44px.
- Spacing sits on an 8px grid. Type has four sizes (`--big`, `--title`, `--text`, `--small`), plus 11px for tab labels.
- Pad with `--top`, `--right`, `--under` and `--left`, never a single side value for both sides. iPhone Duo keeps its clock and camera in an 84px strip on the right. `fit()` in `js/app.js` sets `data-side`, `data-strip` and `data-book` from the space available.
- An outfit is drawn with `flat()`. The large one on Today is `.hero`, where pieces are swiped.
- Light and dark follow the system through `light-dark()`. Reduced motion, transparency and contrast are handled in `css/app.css`.
- A new app file must also be added to `SHELL` in `sw.js`.
- After changing any file in `SHELL`, run `npm run stamp` before committing. It writes the version that tells phones there is an update. `npm test` fails when it is missing.

## Commands

- Run: `python3 -m http.server 8123`, then open `http://localhost:8123/`. It counts as the dev copy, like every address except the live one.
- Syntax check: `for f in js/*.js sw.js; do node --check $f; done`
- Function type check: `deno check supabase/functions/valet/index.ts`. The npm package `deno` works when Deno isn't installed.
- Tests: `npm install`, `npx playwright install chromium`, then `npm test`. If Playwright can't download a browser, set `CHROMIUM_PATH` to one.
- Pictures of every iPhone Duo pose, strip included: `npm run shots -- today` (or `closet`, `trips`, then `dark`, then part of a pose name). Look at them after any layout change.
- Lint: none configured.

## Deployment facts

- Hosting is meant to be GitHub Pages from `main`, at `https://bitsipper.github.io/valet/`. Pushing to `main` deploys once Pages is on. `agent/work` does not deploy.
- The Edge Function is deployed separately from the repo. Changing `supabase/functions/valet/index.ts` changes nothing live until it is deployed, which needs the user's yes each time, as do database migrations. Deploy all of its files together, with `verify_jwt` off.
- The dev copy is hosted by Vercel from `agent/work`, so a push there updates it. It has its own tables (`dev_...`), bucket (`photos-dev`), function (`valet-dev`), account and access code, inside the same Supabase project. It shares the Gemini key, with lower daily caps.
- `valet-dev` is deployed from the same files as `valet`, with `DEV` in `place.ts` set to true. Never commit it as true.
- Every migration runs in the dev copy first: `node supabase/dev-copy.mjs supabase/migrations/<file>`. It refuses anything that would touch a real table.
- Order for the account release: migration 0002, then the function, then `main`. After it, never put an older `js/store.js` back: it can't open the upgraded phone database and would show an empty closet.

## WORKING RULES

One path:
- `main` is the truth, for the code and for these files. Start every session from it: bring `agent/work` up to `main` first, and look for work there that still waits for clearance.
- All work happens on `agent/work`, because `main` is what the phone loads.
- Never merge to `main` until the user clears that merge. Passing tests, a passing review or an earlier yes is not clearance. This includes notes.
- When work is ready, push it to `agent/work` so it reaches the dev copy, check that it opens there, then ask: what changed, how it was checked, what could not be tested, and what to try on the phone in Valet Dev. Updating the dev copy needs no yes, the live app always does. After their yes, merge in the same session, notes included, so both end at the same commit.
- If a session ends with something waiting for clearance, say so and put it at the top of "For the next session" in PROGRESS.md.

Start of every session, and after any compaction:
- Read SPEC.md, PROGRESS.md and recent entries in DECISIONS.md.
- Check PROGRESS.md against git log and the code. If they disagree, trust the code and fix PROGRESS.md.

When asked to continue the work, for each item:
- Do the next unfinished item with the smallest change that works, following existing patterns. No unrelated refactoring.
- Run the tests and compare with the baseline. Introduce no new failures.
- Commit, update PROGRESS.md with the commit and evidence, then commit that and push to agent/work.
- Record decisions and dead ends in DECISIONS.md as they happen. Anything not written to a file is lost.
- Go straight to the next item without stopping for a summary.

Subagents:
- Use them for codebase searches, log reading, research and other noisy work. Ask for conclusions, not raw output.
- Run them in parallel only when their work is independent. Only one agent edits a given file at a time.
- Give each one the objective, relevant files, constraints and expected output.
- Only the main session edits PROGRESS.md and DECISIONS.md. If you are a subagent, do your assigned task only and report back.
- Have the reviewer check each acceptance item before it is marked done. Fix what it fails.

Limits:
- Never edit SPEC.md without my approval. If it looks wrong, record why under blocked.
- Never weaken or delete a test just to make it pass.
- Ask before deploying, spending money, deleting data, changing credentials or touching production.
- If an external action has an unclear result, check whether it happened before retrying.

Stop only when:
- Ready: every acceptance item passed review.
- Blocked: every remaining item needs a decision or access from me.
- Stalled: three attempts at the same problem without new evidence.
Say which one it is and what you need from me.
