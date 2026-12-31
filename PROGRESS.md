# Progress

Updated 2026-12-31. Branch `agent/work`, created from `main` at 72016fd.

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
| Items 46, 27 and 28: My Style, the morning pick, and the rules that check it. Style Me is gone | dad7327, 8161c4d, 98ad13e | `tests/pick.test.mjs` (32) is new, with every pose, and `tests/rls.test.mjs` runs migration 0003 with small copies of pg_cron and pg_net. The real function ran in Deno with everything outside faked. The reviewer failed dad7327 on items 27 and 28 and passed all three on 8161c4d. Its last findings are fixed in 98ad13e, which it hasn't seen. Released on 2026-12-30 after the user's yes: migration 0003, function version 9 (all nine files compared with the repo, no difference), then `main`. First real picks: 2026-12-30 22:40 (40 s, after a try that died at 110 s) and by the schedule on 2026-12-31 at 4:08 (92 s, six pieces, style followed) |
| Item 30: one daily record. Items 31 and 32: learning. Items 12 to 14: tomorrow. Item 29: the side-by-side test. Items 9 and 10: groups, warmth, search. F3. A trip can be changed (proposed 53) | 22c0a3c to 1c1e06f | New: `tests/days`, `habits`, `learned`, `tomorrow`, `blind`, `closet`, `keep`, `grids`. The reviewer failed item 30 once, and items 14 and 29 once, and passed all of them on 2ca22e4. Full run: see below the table. Released on 2026-12-31 after the user's yes: migration 0004, function version 10 (all twelve files compared with the repo, no difference), then `main` |
| Item 1: `npm run lint`, and tests for every line of "Must keep working" | 1300c8c | `tests/keep.test.mjs` |
| Speed: small copies for grids, the engine up to ten times faster with 150 pieces, one start instead of two, a faster and safer morning pick | ab84d0c, f96abd3, beabe2b, 654a939 | Numbers in DECISIONS.md. 10,500 random closets give the same outfits as before |
| Item 48: the morning notification, brought up to the release. Live since 2026-12-31, secret set, first morning still to come | cedb5ef, b932142, e5483f6 and the commits after it | `tests/bell` (18), `tests/bell-screen` (6). The reviewer compared its text with what Today showed on 28 random closets: always the same outfit. A real push service and an iPhone were never tried |
| The tabs follow the camera strip whenever it becomes known | 18aa74a | New test in `tests/layout.test.mjs`, fails without the fix. The user's screenshot was recreated in Chromium. Live since 2026-12-31 |
| Item 49: laundry by itself. Live since 2026-12-31 | the commits after e5483f6 | `tests/laundry` (19): 150 made-up stretches of 45 days against a count kept by hand, Undo, a late answer, two outfits a day, two phones, a trip, offline, no account, five poses. The reviewer failed the first version on two points and passed the second |

Last full run, 2026-12-31 on the fix for the tabs: 726 of 726, the 55 of `tests/batch.test.mjs` apart. The new test in `tests/layout.test.mjs` fails without the fix.

Before that, on items 48 and 49: 724 of 725, the 55 of `tests/batch.test.mjs` apart. The one that failed, "A token near its end is renewed once" in `tests/account.test.mjs`, passed 12 of 12 times when run again, here and on `main`, and `js/account.js` is unchanged. Two token requests went out instead of one, on a busy machine: look at it if it shows again. After that run only tests and notes changed. `npm run lint` and `deno check` are clean, the latter with `@std/encoding` replaced by a stand-in.

Before that, 2026-12-31 on the released state: 681 of 681. 626 in one run, and the 55 of `tests/batch.test.mjs` apart. Two of those 55 only passed when run alone, because this build machine is slow (they take 1 to 3 minutes each). `npm run lint` and `deno check` are clean, the latter with `@std/encoding` replaced by a stand-in.

## For the next session

Live since 2026-12-31: app version `d63a1ccbeb65` (code of 18aa74a), function version 12 (code of 3832630, one version later than its deploy because of the new secret), migrations up to 0004. **The pause has begun, until mid January 2027. Only faults are fixed.** If `agent/work` is ahead of `main`, then only by notes of 2026-12-31 that wait for the user's yes.

Look at these first, in this order:
1. **The notification** (item 48), due every morning at the user's hour, first on 2027-01-01. Ask whether it came on the locked iPhone, and whether a tap opened the right outfit. In the function's log, the `bell` line says `told`, `gone` or `failed`. It is done after three mornings in a row. "Open Valet to see what to wear" is right on a day without a pick.
2. **The first pick by the new function**, expected on 2027-01-02. In the log, the `pick` line has `ms`, `waited`, `attempts` and the tokens `in`, `thought`, `out`. Cost: $1.50 per million in, $7.50 out, thinking counts as out. Compare with 2026-12-31: about 90 s, one outfit per occasion, tokens not logged yet. A check for that morning is scheduled in the chat of 2026-12-31, so it may have been reported there.
3. **The tabs on the closed iPhone Duo** (items 18 and 19): did they ever land at the bottom again, and is the greeting always there? The fix is proven only in Chromium.
4. **Laundry** (item 49): counting began on 2026-12-31. Is it right about what is in the wash, and does the user remember All Clean?
5. Do the questions in the morning (worn yesterday, which would you wear) annoy?

Good to know:
- During the side-by-side test the notification doesn't name the outfit, unless the user chose one the evening before. They were told both, and left the test on.
- Tomorrow is only shown when the user taps the date. The rules suggest there, not Gemini, and there is no notification in the evening. The user asked about this on 2026-12-31.
- The branch `agent/notification` is merged and no longer needed. Deleting it needs the user's yes.
- Sample Clothes is off in the account (checked 2026-12-31), so days will be recorded.
- To stop the schedule of the pick: `select cron.unschedule('valet-morning-pick')`, with the user's yes.
- Publishing: on 2026-12-30 GitHub's queue held a release back for hours. A new empty commit on `main`, with the user's yes, ran at once. Check `VERSION` in the live `sw.js` before saying that something is live.
- Still nobody has reported on: names of the real pieces, adding many photos at once, a real style number, a product link, a listing page. The user has dressed from a suitcase, so ask what was wrong with it (item 43).
- Not in the repo on purpose: the 7 test photos and the access code.
- Tests: with two cores, `tests/batch.test.mjs` alone takes 14 minutes. Run it by itself.

## In progress

- Items 24 and 25: built and live, no real store tried yet. Items 44, 45 and 47: live, nobody has reported yet. Item 43 needs a real trip. Item 34 needs the user's phone and eye.
- Item 7: built. Its color rule is looser than SPEC says, see Blocked.
- Items 15 to 17: live. Not yet seen live: offline changes sent later, and a restore on a fresh phone.
- Item 3: tag, studio, pick and taste work live. Lookup has not been tried.
- Items 18 and 19: pass in a resized browser. On the phone, Today when closed was seen on 2026-12-31 and looks right with the tabs on the side. The other poses and screens weren't reported.
- Item 20: still open: open upright (the fold runs across the middle), the Also pack rows, Delete Trip, the empty Trips drawing, and a piece opening beside the grid (way in DECISIONS.md).
- Item 21: the search and the place in the Closet are kept now. Photos in progress while the phone opens or closes are not tested.
- Item 32: when no habit is in force and the model marks no stretch, there is none. SPEC says always.

Small leftovers from the reviews:
- With two phones, a Change Trip sheet that was left open writes its old length back, and closing the bag on one phone while the other changes the trip can leave it unpacked. The last one wins.
- A phone still on the version before the daily record skips the days of another phone for good. The account has them.
- The access code should be long and random: guesses aren't counted (why: DECISIONS.md).
- "Picked for your style" takes room from the reason when closed sideways, where it scrolls.
- A saved name with a pattern and two color words, like "Navy Blue Striped Shirt", stays as it is when the color is corrected. The form shows it, so it can be retyped.
- At 150% text, closed sideways, the plan labels touch.
- A photo that the account can never deliver to a second phone keeps its piece waiting, and it is never listed.
- With no account, a photo whose piece was removed or replaced while the app was closing stays on the phone unused.
- At 594x368, the Shoes choice in the Weather sheet needs scrolling.
- At 594x368, nothing shows that the reason scrolls. A fade at the bottom edge would help.
- Open sideways, a sheet caught while it is still appearing turns solid at once.

## Next

The pause. Item 11 with more real pieces, and what the first mornings show.

## Blocked

- Item 7: SPEC lists a piece when its studio shot differs from the photo by more than item 4 allows. Built instead: only when it differs from both the photo and the color Gemini read from it, and patterned pieces get twice the room, because the studio shot corrects warm indoor light on purpose. It was put to the user on 2026-12-30, who said "this is good" to the release as a whole. Confirm it once they have seen real pieces.
- Items 11, 22, 23, 29, 34 and 43 need the user on their phone.
- Item 4 needs their 7 test photos again. Item 25 needs 10 style numbers or links. All are listed in SPEC.md under "Needed from the user".

## Unverified

- The morning pick with the real model: how good the picks are, whether it keeps to one top and one bottom, how long it takes, what it costs. Only the user can judge the outfits.
- Whether the function can reach Open-Meteo. If it can't, the phone's own forecast is used, but then the early pick isn't made.
- The small copies on an iPhone.
- The redesign on the user's iPhone Duo beyond Today when closed, which two screenshots of 2026-12-31 show working, with real photos, the greeting and a suitcase. Insets are only simulated here.
- Whether a notification arrives. Apple's push service has registered the phone, nothing was sent yet.
- Live `lookup`.
- Studio shots beyond one piece. The gray sweatshirt came back transparent, whole, front view, no hanger, with its contrast panels kept. The other 6 test photos have not been run.
- Anything in Safari or on an iPhone: the worker, the model, file picking, storage limits, and saving a backup file from a Home Screen app. WebKit could not be installed in the build environment.
- Backup size and memory with 100 or more photographed pieces.
- Weather by location, city search (now also for the home city), the forecast per day and past years, all from Open-Meteo. It can't be reached from the build environment.
- Real stores. Many large ones refuse servers, so some links will answer that the store says no. How often is unknown.
- Whether Supabase's hosted runtime allows the address check (`Deno.resolveDns`). Google's public DNS is the backup, and a link is refused if both fail.
- The phone database upgrade on Safari.
- Supabase pauses free projects after about a week without use. The phone keeps working and changes wait, but the cloud copy is out of reach until it is resumed.
