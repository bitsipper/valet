# Progress

Updated 2026-12-29. Branch `agent/work`, created from `main` at 72016fd.

## Baseline (at 72016fd)

At that commit the repo had no tests and no lint. These results came from throwaway browser scripts (Playwright, Chromium only) that are not in the repo.

Works:
- All JavaScript passes `node --check`. The app loads with no console errors.
- Swiping, shuffling, logging a wear, sorting, trips, backup and restore, and offline reload.
- On-phone cutout: 9 of 10 usable composite photos clean, about 2 seconds each on a desktop.
- The Gemini flow against a stand-in server: wrong code, tagging, studio shot, correction request, failure falling back to the cutout, styling.
- Speed: 12 outfits from 150 items in about 70 ms, a 7 day trip in about 340 ms, on a desktop.
- Changing between closed and open iPhone Duo sizes keeps the outfit and typed text.
- Layout has no sideways overflow from 320 to 1280 px wide.

Already fails:
- F1. One unreadable photo in a batch closes the sheet and drops the photos after it (`loadPhoto` in `js/app.js`). Fixed in d68582a.
- F2. After Repack, "left to pack" can be wrong once something is ticked, because ticks for pieces no longer in the bag still count (`d.pack` handler in `js/app.js`). Found by reading, not reproduced.
- F3. At 150% text size, 2 labels in the Closet category control are clipped.
- F4. On real photos of hanging clothes, the cutout keeps hangers and can lose part of a sleeve (seen on 2 of 7). Folded jeans stay folded. Studio shots exist to cover this.
- F5. iPhone Duo closed and sideways (594x368): the tab bar covers the clothes and Wear Today is off screen. The page must be scrolled 192px to reach it.
- F6. iPhone Duo open (669x867, 951x585): usable, but it is the phone layout stretched. No side by side view, and nothing avoids the fold.

## Done

| Item | Commit | Evidence |
| --- | --- | --- |
| Closet, outfits, cutout, trips, offline, backup | bf395ce | Baseline above |
| Dark fabric keeps its color when brightened | a7d211f | Seen fixed only through the stand-in run, no dedicated check |
| Gemini studio shots, tagging, lookup, styling, access code, daily caps | 72016fd | App side passes against a stand-in. Server side unverified |
| Redesign of Today, and layouts for every iPhone Duo pose. Fixes F5, and F6 when open sideways | cdcf37b to 5e680a0 | `npm test`: 56 of 56, Chromium with simulated insets. Reviewer passed it on the third round. The new layout tests fail on the earlier commits |
| Function finds the Gemini key even when its saved name has a trailing space | 95ce654 | Deployed as version 6. `ping` returns `key: true`. First real calls on 2026-12-29: tag 200 in 2.0 s, studio 200 in 9.4 s |
| Feedback round 1, item 1: outfits, shuffles, Style Me and trips without shoes | 3c12f5c, d68582a | `tests/engine.test.mjs`, `tests/screens.test.mjs`. No change for closets with shoes in 7,633 comparisons |
| Feedback round 1, items 2 and 3: the store's own photo by style number or product link, and a listing page to tick | 0dbe027, d68582a | `tests/products.test.mjs`, `tests/brain.test.mjs`, `tests/screens.test.mjs`. **Only stand-ins and invented stores so far** |
| Feedback round 1, item 4: sign-in, and a cloud copy that restores on any phone | 76c42b8, d68582a | `tests/account`, `sync`, `rls`, `signin`. Row level security checked in real Postgres. The real function ran in Deno against a fake Supabase. Live since 2026-12-29: migration 0002 applied, function version 7. With the public key or no sign-in, the function, all tables and the bucket refuse or return nothing |
| Feedback round 1, item 5: brand and color filters | 3c12f5c, d68582a | `tests/filter.test.mjs`, `tests/screens.test.mjs` |
| Fixes from the review of round 1 (8 bugs, 3 of which could lose photos) | d62af74 and the commit after it | `npm test`: 196 of 196. Ten of the new checks fail on d68582a. The reviewer confirmed all 8 in a second look |
| Blank screen after the round 1 release, and a real app icon | 268006d | `tests/update.test.mjs`, `npm test`: 201 of 201. The phone's path replayed with the real backup, 8 of 8 pieces back |
| Square around Done and other first buttons when a sheet opens (seen on the user's phone) | ddcc83b | New test in `tests/screens.test.mjs` fails on d624b9d. `npm test`: 202 of 202. The ring itself was never drawn by Chromium, so the phone is the real check |

## For the next session

- **Waiting for the user's clearance:** ddcc83b, the square around Done. On `agent/work` only.
- **SPEC.md needs an edit, once the user approves the travel flow.** They agreed on 2026-12-29 to: picks for all three plans in the one daily call (27), both picks shown unlabeled each morning, kept at 15 of 20 (29), profiles made during the 50 photo upload (26), Settings as a fourth tab, every control a pill, one set of springs that follow the finger. Also new from them: suggestions use location, and while away they come from a packed suitcase. Recording (30) is no longer urgent, they will use it once more photos are in. A trip has a length the user sets and a type, business or leisure. Their usual trip is business, 3 days.
- "Order of work" in SPEC.md still starts with item 30, recording suggestions and choices, but see the line above. Its migration needs the user's yes before it goes live.
- Feedback round 1 and the blank screen fix are live since 2026-12-29. The user's account exists, and the live project holds all 8 pieces and 16 photos (counted 2026-12-29, 16:28 Central).
- Ask the user how these went, nobody has reported on them: one real style number, one product link, one listing page, signing in after adding the app again for the new icon. `daily_usage` shows no store look-up yet.
- Not in the repo on purpose: the 7 test photos (item 4 needs the user to attach them again) and the access code (needed for live checks in item 3).
- Check what is waiting with `git log origin/main..origin/agent/work`.

## In progress

- Items 24 and 25: built and live, no real store tried yet. Items 26 to 34: not started.
- Item 1: `npm test` covers layout, Today, adding, the account, sync and database rules. Still missing: `npm run lint`, and tests for trips, offline reload and dark.
- Item 2: F1 is fixed with a test. F2 and F3 are open.
- Item 9: color works. Grouping by type and the warmth filter are not built. Item 10 (search) is not built.
- Items 15 to 17: live. Pieces, photos and settings reached the real account, and outsiders are refused. Not yet seen live: wears and trips arriving, offline changes sent later, and a restore on a fresh phone.
- Item 3: tag and studio work live. Style and lookup have not been tried.
- Items 18 and 19: pass in a resized browser. Not yet confirmed on the phone.
- Item 20: open sideways has even columns and nothing on the fold on Today, the Closet grid, the trip bag and trip cards. Still open: open upright (the fold runs across the middle), the Also pack rows, Delete Trip, the empty Trips drawing, and a piece opening beside the grid.
- Item 21: outfit, open sheet and typed text are kept. Scroll position and photos in progress are not tested.

Small leftovers from the reviews:
- With no account, a photo whose piece was removed or replaced while the app was closing stays on the phone unused.
- At 594x368, the Shoes choice in the Weather sheet needs scrolling.
- A new reason opens part way down if the last one was scrolled (`captions()` in `js/app.js`, set `scrollTop` to 0).
- At 594x368, nothing shows that the reason scrolls. A fade at the bottom edge would help.
- In Settings, messages can cover Save a Backup for 3 seconds.
- Closed sideways, the "Logged for today" message covers part of Shuffle for 6 seconds.

## Next

Item 30, then item 1, then item 2. Items 1, 2, 5 to 10, 12 to 15, 18 to 21, 26 to 28 and 30 to 32 can be built and tested with stand-ins while the blocked items wait.

## Blocked

- Items 11, 22, 23 and 29 need the user on their phone.
- Item 4 needs their 7 test photos again. Item 25 needs 10 style numbers or links. Items 33 and 34 need a reference they like. Item 27 has two questions for them. All are listed in SPEC.md under "Needed from the user".

## Unverified

- The redesign on the user's iPhone Duo. Two screenshots of the old version confirm the phone and its strip. Insets were only simulated here.
- Live `style` and `lookup`.
- Studio shots beyond one piece. The gray sweatshirt came back transparent, whole, front view, no hanger, with its contrast panels kept. The other 6 test photos have not been run.
- Anything in Safari or on an iPhone: the worker, the model, file picking, storage limits, and saving a backup file from a Home Screen app. WebKit could not be installed in the build environment.
- Backup size and memory with 100 or more photographed pieces.
- Weather by location (Open-Meteo).
- Real stores. Many large ones refuse servers, so some links will answer that the store says no. How often is unknown.
- Whether Supabase's hosted runtime allows the address check (`Deno.resolveDns`). Google's public DNS is the backup, and a link is refused if both fail.
- The phone database upgrade on Safari.
- Supabase pauses free projects after about a week without use. The phone keeps working and changes wait, but the cloud copy is out of reach until it is resumed.
