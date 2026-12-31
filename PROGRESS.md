# Progress

Updated 2026-12-30. Branch `agent/work`, created from `main` at 72016fd.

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
- F2. Fixed with the suitcase (3024893): only pieces in the bag are counted. After Repack, "left to pack" can be wrong once something is ticked, because ticks for pieces no longer in the bag still count (`d.pack` handler in `js/app.js`). Found by reading, not reproduced.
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
| Items 33, 35 and 36: motion that follows the finger, Settings as a tab, every control a pill | e31e980, 934ab66, 09052e1 | `npm test`: 223 of 223. `tests/motion.test.mjs` is new, and its checks for pills, the tab, flicks and pulling a sheet fail on 71e3b73. The reviewer failed e31e980 on 5 points and passed 934ab66. Chromium only, never seen on an iPhone |
| Items 5, 6 and 8: any number of photos at once, kept whole through closing and outages. Items 7 and 26 are built, see below | 4a0aaff to 8fc3f74 | `tests/batch.test.mjs`, 52 tests with a stand-in for Gemini. The reviewer failed three versions and passed 8fc3f74. Chromium only, no real batch yet |
| Items 37 to 42: the suitcase, with F2 | 3024893 to cede06e | `tests/suitcase.test.mjs` (22) and `tests/trips.test.mjs` (37), and every pose in `tests/layout.test.mjs`. The reviewer found 17, then 11, then 5 problems. All six pass on cede06e, and nothing it found blocks a release. `npm test` files on f59681c: 347 of 347. Weather only from a stand-in |
| Items 44 and 47: home city and what clothes are called. Item 45 as it first was | d197b77, b106b4b, db9b7fa | `tests/names.test.mjs` (15) and `tests/personal.test.mjs` (26) are new, with every pose. The reviewer failed the first two and passed db9b7fa. `npm test` on db9b7fa: 387 of 388. The one failure, the quick flick in `tests/motion.test.mjs`, also fails here on 7501d00, before this work. Live since 2026-12-30 |
| Item 45 as changed by the user on 2026-12-30: a greeting on Today, with the date and the day's forecast | c4aa17e, f86a030, 3b3dad5 and the commit after it | `tests/personal.test.mjs` (now 35), every pose. The reviewer failed the first two and passed 3b3dad5, and its last two small findings are fixed in the commit after it. `npm test`: see the line below the table. Live since 2026-12-30 |
| Items 46, 27 and 28: My Style, the morning pick, and the rules that check it. Style Me is gone | dad7327, 8161c4d, 98ad13e | `tests/pick.test.mjs` (32) is new, with every pose, and `tests/rls.test.mjs` runs migration 0003 with small copies of pg_cron and pg_net. The real function ran in Deno with everything outside faked. The reviewer failed dad7327 on items 27 and 28 and passed all three on 8161c4d. Its last findings are fixed in 98ad13e, which it hasn't seen. Released on 2026-12-30 after the user's yes: migration 0003, function version 9 (all nine files compared with the repo, no difference), then `main`. **No real pick has been made yet** |

Last full run: 432 of 432 on 98ad13e. The quick flick, which failed on an earlier build machine, passes here, also on b3b8eb9 (397 of 397).

## For the next session

- **Start with item 30**, the daily record that learning needs. The user agreed on 2026-12-30 to build it next, before the side-by-side test (29) and tomorrow's outfit (12 to 14). They had thought it was built: only the wears are saved today. No code exists for it. Its database change (a new record kind) needs their yes.
- For item 30: what was suggested, and by whom, is in `S.queue` (`n` and `why` mark a pick), `refill()` builds it, `change()` is a swap, `shuffle()` a shuffle, `wear()` the log, `newDay()` the turn of the day. The `kind` check on `records`, `COLLECTIONS` in `js/store.js`, and `KINDS` in `tests/cloud.mjs` list the record kinds. An older app ignores a kind it doesn't know. A new store in IndexedDB needs a version upgrade on the phone, which was never tried on Safari beyond version 2.
- Items 46, 27 and 28 were released on 2026-12-30, around 22:35 Central. Nothing waits for clearance. Version `c2bb70e29513` is the one to look for in the live `sw.js`.
- Checked live: the schedule is active, its call reached the function with a valid ticket, the function read the real closet and answered `hour` (22:33). So pg_cron, pg_net, the ticket and `auth.sessions` work.
- **Not seen yet, look at this first:** whether a real pick was made. In the database: the settings record `pick`, `daily_usage` with kind `pick`, photos ending in `-s` in the bucket, `net._http_response` (kept for 6 hours) and `cron.job_run_details`. In the function's log, the line `tick` says how many pictures were seen. Then ask the user how good the outfits are, and measure what one costs. The estimate is 4 cents.
- If the picks are poor, better instructions or another model come before learning.
- To stop the schedule: `select cron.unschedule('valet-morning-pick')`, with the user's yes.
- Items 44, 45 and 47, with the greeting, went live on 2026-12-30 after the user's yes. Ask how the greeting, the temperature, the home city search and the names look on the phone.
- Publishing: on 2026-12-30 GitHub's queue held a release back for hours. Restarting the job didn't help. A new empty commit on `main`, with the user's yes, ran at once. Check `VERSION` in the live `sw.js` before saying that something is live.
- Ask the user whether any of their pieces reads badly. The names were never tried on their real closet, only on made-up ones.
- Adding many photos, the suitcase and function version 8 went live on 2026-12-30. The user is trying them and hasn't reported yet. Ask what went wrong, how many photos were added at once, how long it took, and whether anything stutters.
- Seen in the live database on 2026-12-30, 07:40 Central: 13 pieces, all with a profile, none unfinished and none on the check list. 1 trip and 2 wears have arrived. So items 15 and 26 work with the real account and the real Gemini. Whether the 5 new pieces came as one batch is not known.
- Feedback round 1 and the blank screen fix are live since 2026-12-29. The user's account exists, and the live project holds all 8 pieces and 16 photos (counted 2026-12-29, 16:28 Central).
- Ask the user how these went, nobody has reported on them: one real style number, one product link, one listing page, signing in after adding the app again for the new icon. `daily_usage` shows no store look-up yet.
- Not in the repo on purpose: the 7 test photos (item 4 needs the user to attach them again) and the access code (needed for live checks in item 3).
- Check what is waiting with `git log origin/main..origin/agent/work`.

## In progress

- Items 24 and 25: built and live, no real store tried yet. Items 44, 45 and 47: live, nobody has reported yet. Items 27, 28 and 46: live, no real pick seen yet. Items 29 to 32: not started. Item 43 needs a real trip. Item 34: every pose, light and dark, was looked at in a simulated phone. The user's phone and their eye against Apple Wallet are missing.
- Item 1: `npm test` covers layout, Today, adding, the account, sync and database rules. Still missing: `npm run lint`, and tests for trips, offline reload and dark.
- Item 2: F1 and F2 are fixed with tests. F3 is open.
- Item 7: built. Its color rule is looser than SPEC says, see Blocked.
- Item 26: live since 2026-12-30. All 13 real pieces have a profile.
- Items 12 and 13: weather per day and city exists for trips. The Today and Tomorrow choice doesn't.
- Item 9: color works. Grouping by type and the warmth filter are not built. Item 10 (search) is not built.
- Items 15 to 17: live. Pieces, photos and settings reached the real account, and outsiders are refused. Wears and a trip arrived too. Not yet seen live: offline changes sent later, and a restore on a fresh phone.
- Item 3: tag and studio work live. Lookup has not been tried. Style is replaced by `pick` and `taste`.
- Items 18 and 19: pass in a resized browser. Not yet confirmed on the phone.
- Item 20: open sideways has even columns and nothing on the fold on Today, the Closet grid, the trip bag and trip cards. Still open: open upright (the fold runs across the middle), the Also pack rows, Delete Trip, the empty Trips drawing, and a piece opening beside the grid.
- Item 21: outfit, open sheet and typed text are kept. Scroll position and photos in progress are not tested.

Small leftovers from the reviews:
- After three picks in a day, a changed style counts from the next morning, and nothing says so.
- "Picked for your style" takes room from the reason when closed sideways, where it scrolls.
- A trip's city, dates and length can't be changed after it is made, except by staying longer. Not in SPEC, worth proposing.
- A saved name with a pattern and two color words, like "Navy Blue Striped Shirt", stays as it is when the color is corrected. The form shows it, so it can be retyped.
- At 150% text, closed sideways, the plan labels touch.
- A photo that the account can never deliver to a second phone keeps its piece waiting, and it is never listed.
- With no account, a photo whose piece was removed or replaced while the app was closing stays on the phone unused.
- At 594x368, the Shoes choice in the Weather sheet needs scrolling.
- At 594x368, nothing shows that the reason scrolls. A fade at the bottom edge would help.
- Open sideways, a sheet caught while it is still appearing turns solid at once.
- Closed sideways, the "Logged for today" message covers part of Shuffle for 6 seconds.

## Next

Item 30, then 29, then 12 to 14.

## Blocked

- Item 7: SPEC lists a piece when its studio shot differs from the photo by more than item 4 allows. Built instead: only when it differs from both the photo and the color Gemini read from it, and patterned pieces get twice the room, because the studio shot corrects warm indoor light on purpose. It was put to the user on 2026-12-30, who said "this is good" to the release as a whole. Confirm it once they have seen real pieces.
- Items 11, 22, 23, 29, 34 and 43 need the user on their phone.
- Item 4 needs their 7 test photos again. Item 25 needs 10 style numbers or links. All are listed in SPEC.md under "Needed from the user".

## Unverified

- The morning pick with the real model: how good the picks are, whether it keeps to one top and one bottom, how long it takes, what it costs. Only the user can judge the outfits.
- Whether the function can reach Open-Meteo. If it can't, the phone's own forecast is used, but then the early pick isn't made.
- The small copies on an iPhone.
- The redesign on the user's iPhone Duo. Two screenshots of the old version confirm the phone and its strip. Insets were only simulated here.
- Live `lookup`.
- Studio shots beyond one piece. The gray sweatshirt came back transparent, whole, front view, no hanger, with its contrast panels kept. The other 6 test photos have not been run.
- Anything in Safari or on an iPhone: the worker, the model, file picking, storage limits, and saving a backup file from a Home Screen app. WebKit could not be installed in the build environment.
- Backup size and memory with 100 or more photographed pieces.
- Weather by location, city search (now also for the home city), the forecast per day and past years, all from Open-Meteo. It can't be reached from the build environment.
- Real stores. Many large ones refuse servers, so some links will answer that the store says no. How often is unknown.
- Whether Supabase's hosted runtime allows the address check (`Deno.resolveDns`). Google's public DNS is the backup, and a link is refused if both fail.
- The phone database upgrade on Safari.
- Supabase pauses free projects after about a week without use. The phone keeps working and changes wait, but the cloud copy is out of reach until it is resumed.
