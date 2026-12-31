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
| `js/engine.js` | Outfit scoring, what makes an outfit absurd (`fits`), outfit reason text, the smallest bag. Pure functions |
| `js/pick.js` | What the phone and the server agree on about the morning pick: its shape, when it still stands, whose style counts. Pure functions |
| `js/days.js` | The daily record: what was shown, swapped and worn, one per phone and day. `whole()` reads a day from all phones. Pure functions |
| `js/laundry.js` | What is in the wash because it was worn often enough. Pure functions |
| `js/bell.js` | The morning notification on this phone: permission, address, hour |
| `js/habits.js` | What the daily records show about the user's habits, and what of it counts. Pure functions |
| `js/suitcase.js` | Trips: what is at home, on the road or in the wash, changes to a bag and to the trip itself. Pure functions |
| `js/weather.js` | City search, a forecast per day, and what is usual there. Open-Meteo, no key |
| `js/color.js` | OKLCH conversion, color names and families, paper color. Pure functions |
| `js/names.js` | What a piece is called on screen: brand, color, type, no two alike. Pure functions |
| `js/filter.js` | Closet filters by category, brand, color and warmth, groups by type, and search. Pure functions |
| `js/cutout.js`, `js/cutout.worker.js` | Photo cleanup. The model runs in a worker |
| `js/brain.js` | Calls to the server function: tag, studio, lookup, page, photo, pick, taste, bell |
| `js/batch.js` | Adding many photos: saves them first, then details, cutout and studio shot, each step saved with its piece |
| `js/store.js` | IndexedDB: `items`, `wears`, `trips`, `settings`, `photos`, plus `outbox` (changes not in the cloud yet) and `meta` |
| `js/account.js` | The owner's sign-in, through Supabase Auth with plain fetch |
| `js/sync.js` | Keeps the phone and the cloud copy the same. The phone always works alone |
| `js/motion.js` | Springs, and the finger's speed. Pure functions plus `spring()` and `play()`, which animate an element |
| `js/art.js`, `js/samples.js` | Drawn garments and the sample closet |
| `model/` | ONNX Runtime Web and the U2-Net model. Vendored, don't edit |
| `sw.js` | Offline support. Lists every file in the app shell, and keeps each version whole |
| `index.html` | Also holds the small script that explains and repairs a failed start. It must not depend on any other file |
| `tests/` | Logic, browser and database tests. `helpers.mjs` holds every iPhone Duo size, with its strip, and a stand-in for the weather service. `cloud.mjs` is a stand-in for the Supabase project |
| `supabase/functions/valet/` | `index.ts` (Gemini, access, caps), `pick.ts` (the morning pick and the guess at the user's style), `habits.ts` (the weekly summary, and what one ring of the clock does), `notify.ts` (what the morning notification says, and when), `push.ts` (encrypts and signs it, no library), `products.ts` (reads store pages safely), `accounts.ts` (one owner, and who may come in). It also uses `js/pick.js`, `suitcase.js`, `weather.js`, `engine.js`, `color.js`, `days.js`, `habits.js`, `laundry.js`, `names.js`, `filter.js` and `art.js` |
| `supabase/migrations/` | Database, photo bucket, row level security, and the clock for the morning pick |

## Conventions the code follows

- Plain ES modules, no framework, no dependencies in the app (Playwright is for tests only), 2-space indent, single quotes, semicolons.
- Screens are template strings. Buttons carry `data-do="name"` and are handled by the `DO` table in `js/app.js`.
- Text from people, Gemini or files goes through `esc()` or `textContent`. Never into HTML raw.
- Gemini output is validated in `clean()` in `js/brain.js`, or `read()` in `pick.ts` and `sanePick()` in `js/pick.js`, before use.
- The morning pick is the settings record `pick`. Only the server writes it, and it arrives like any other record. `refill()` puts its outfits first, each checked by `morning()` with `fits()`. `takePick()` shows a new one and `touched()` says when not to. The record also keeps the pick of the day before, read it with `pickOn()`. `askPick()` runs after every save to the account and asks only when no pick stands.
- The user's style is the record `style`, a guess from the closet is `styleDraft`. Never write a guess into `style`.
- Small copies of pictures for the model are stored as `<photo>-s`. `wipe()` in `js/store.js` and the sync remove them with their picture.
- Writes go through `write()`, which waits for storage and shows a message when saving fails.
- Every Gemini feature has an on-phone fallback. The app must work with no account and no access code.
- A piece being added carries `todo`, `by`, `check` and more, explained at the top of `js/batch.js`. Use `wearable()` for anything that dresses the user, `items()` for the closet. Work that takes time ends in `store.edit`, which starts from what is saved at that moment, never from an older copy.
- `wearable()` is what can be put on today: the suitcase on a trip, what is at home otherwise. Change a trip with `setTrip()`, from how it is at that moment, because its weather may arrive at any time. Read one through `bag.saneTrip()`.
- On screen a piece is called `called(it)`, never `it.name`, which is only what was saved. `typed: true` marks the user's own words. An element with `data-name` gets two lines, and `fitNames()` shortens what needs more.
- First name and home city are settings records of their own (`S.me`, `saveMe()`), apart from `main`. A record is sent to the account whole, so what must not be undone by another phone needs its own. Put the name in a line with `you()`, once per screen. On Today that line is the greeting, `hello()`.
- Today's forecast at home is `sky`, kept on the phone only (`valet-sky`) and never saved to the account. A temperature the user sets by hand is saved, and counts for that day. `tempNow()` chooses.
- The outfit chosen for tomorrow is a settings record, `planned0` or `planned1` on alternating days, apart from `main`. Read it with `plannedOn()`, on the server too (`js/pick.js`). `viewDay()` is the day on screen, `trip()` and `wearable()` take a day.
- Only what the user changed teaches a habit, never a suggestion they accepted. What counts for a worn outfit is `wears`, not the daily record.
- Nothing on screen may tell whose outfit is whose while the side-by-side test runs (`duel()`).
- Pictures in grids and lists use the phone's own small copies, `store.grid()`. They sit in `meta`, and are never uploaded or backed up.
- Every change goes through `store.set`, `edit`, `remove`, `savePhoto` or `dropPhoto`, which also queue it for the cloud. Never write to IndexedDB another way.
- What goes to the wash by itself is never stored. It follows from `wears`, see `js/laundry.js`, on the phone and on the server. On screen `laundry` on a piece from `items()` is true for both kinds, so write a piece back from `S.own`, never from `byId()`. Bring a piece back with `washing()`, which sets `clean`.
- An outfit needs a top and a bottom. Shoes and a layer are optional, so code must cope with neither.
- A picture from a store is used as it is. Nothing is redrawn unless the user asks.
- The interface is black and white. Color comes from the clothes and `paperFor()`. No brand color.
- Title case for buttons, sentence case elsewhere, plain words, no em dashes. Touch targets are at least 44px.
- Every control is a pill. Rounded rectangles hold content. `tests/motion.test.mjs` checks it.
- Movement goes through `spring()` in `js/motion.js`, with the finger's speed when there is one. In CSS use only `--move` and `--pop`. No `linear()` easing: Safari before 27.3 drops frames with it. `still()` means reduced motion, so change things at once.
- `closeSheet()` closes the sheet at once and lets its picture slide out as `.leaving`. Check `sheet.open`, not whether an element of the sheet exists.
- Spacing sits on an 8px grid. Type has four sizes (`--big`, `--title`, `--text`, `--small`), plus 11px for tab labels.
- Pad with `--top`, `--right`, `--under` and `--left`, never a single side value for both sides. iPhone Duo keeps its clock and camera in an 84px strip on the right. `fit()` in `js/app.js` sets `data-side`, `data-strip` and `data-book` from the space available. A ResizeObserver on `.probe` runs it again, because an iPhone can report the strip late and without a resize.
- An outfit is drawn with `flat()`. The large one on Today is `.hero`, where pieces are swiped.
- Light and dark follow the system through `light-dark()`. Reduced motion, transparency and contrast are handled in `css/app.css`.
- A new app file must also be added to `SHELL` in `sw.js`, and to the list in `index.html` that repairs a failed start.
- After changing any file in `SHELL`, run `npm run stamp` before committing. It writes the version that tells phones there is an update. `npm test` fails when it is missing.

## Commands

- Run: `python3 -m http.server 8123`, then open `http://localhost:8123/`. Port 8123 is one of the two origins the server function allows.
- Syntax check: `for f in js/*.js sw.js; do node --check $f; done`
- Function type check: `deno check supabase/functions/valet/index.ts`. The npm package `deno` works when Deno isn't installed. Run it on a copy of `js/` and `supabase/` outside the repo, or it trips over `package.json`.
- Tests: `npm install`, `npx playwright install chromium`, then `npm test`. If Playwright can't download a browser, set `CHROMIUM_PATH` to one, such as `/usr/bin/google-chrome`. For a long run, copy the repo and run it there, because the tests read the files as they are at that moment. `tests/batch.test.mjs` takes about 14 minutes and goes last, alone.
- Pictures of every iPhone Duo pose, strip included: `npm run shots -- today` (or `closet`, `trips`, then `dark`, then part of a pose name). Look at them after any layout change.
- Lint: `npm run lint` (ESLint, correctness only).

## Deployment facts

- Hosting is meant to be GitHub Pages from `main`, at `https://bitsipper.github.io/valet/`. Pushing to `main` deploys once Pages is on. `agent/work` does not deploy.
- The Edge Function is deployed separately from the repo. Changing `supabase/functions/valet/index.ts` changes nothing live until it is deployed, which needs the user's yes each time, as do database migrations. It is made of its seven files (`index`, `pick`, `habits`, `notify`, `push`, `products`, `accounts`) and the eleven from `js/` that it uses, so changing one of those eleven needs a deploy too. Since version 11 they aren't uploaded: the deployed function is one line that imports `supabase/functions/valet/index.ts` from raw.githubusercontent.com at a full commit id. Push that commit first, compare the 18 files there with the reviewed ones by hash, then deploy that one file as `supabase/functions/valet/index.ts` with `verify_jwt` off. Then ask it something (a plain GET answers 405) and see the new version in the log. Going back is the same with an older commit. Never rewrite the history of a commit that is live. Why: DECISIONS.md.
- Order for the morning pick: migration 0003, then the function, then `main`.
- Order for the daily record and learning: migration 0004, then the function, then `main`. Other orders lose nothing, days then wait on the phone.
- Order for the notification and laundry: the function, then `main`, then the secret `VALET_PUSH_KEY` (`node supabase/push-key.mjs`, never shown). No migration. Without the secret nothing is sent and Settings says so. Secrets are entered by the user in the Supabase dashboard, not through the connector, and each change makes a new version of the function.
- Order for the account release: migration 0002, then the function, then `main`. After it, never put an older `js/store.js` back: it can't open the upgraded phone database and would show an empty closet.

## WORKING RULES

One path:
- `main` is the truth, for the code and for these files. Start every session from it: bring `agent/work` up to `main` first, and look for work there that still waits for clearance.
- All work happens on `agent/work`, because `main` is what the phone loads.
- Never merge to `main` until the user clears that merge. Passing tests, a passing review or an earlier yes is not clearance. This includes notes.
- When work is ready, push it to `agent/work`, say so and ask. There is no test version for the phone, so show what the user needs to decide: what changed, how it was checked, pictures of changed screens, and what could not be tested. After their yes, merge in the same session, notes included, so both end at the same commit. Then say what to try on the phone.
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
