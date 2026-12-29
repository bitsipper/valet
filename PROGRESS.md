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
- F1. One unreadable photo in a batch closes the sheet and drops the photos after it (`loadPhoto` in `js/app.js`).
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

## For the next session

- The user liked the redesign on 2026-12-29 and will bring feature feedback next. New features outside SPEC.md need its scope changed first, with their approval.
- Not in the repo on purpose: the 7 test photos (item 4 needs the user to attach them again) and the access code (needed for live checks in item 3).
- `main` is what the phone shows. It holds everything up to 22aed77.

## In progress

- Item 1: `npm test` exists and covers layout and Today. Still missing: `npm run lint`, and tests for adding a piece, trips, backup, offline and dark.
- Item 3: tag and studio work live. Style and lookup have not been tried.
- Items 18 and 19: pass in a resized browser. Not yet confirmed on the phone.
- Item 20: open sideways has even columns and nothing on the fold on Today, the Closet grid, the trip bag and trip cards. Still open: open upright (the fold runs across the middle), the Also pack rows, Delete Trip, the empty Trips drawing, and a piece opening beside the grid.
- Item 21: outfit, open sheet and typed text are kept. Scroll position and photos in progress are not tested.

Small leftovers from the review:
- A new reason opens part way down if the last one was scrolled (`captions()` in `js/app.js`, set `scrollTop` to 0).
- At 594x368, nothing shows that the reason scrolls. A fade at the bottom edge would help.
- In Settings, messages can cover Connect or Save a Backup for 3 seconds.
- Closed sideways, the "Logged for today" message covers part of Shuffle for 6 seconds.

## Next

SPEC.md is approved. Finish item 1, then item 2. Items 1, 2, 5 to 10, 12 to 15 and 18 to 21 can be built and tested with stand-ins while the blocked items wait.

## Blocked

- Items 22 and 23 need the user on their phone. GitHub Pages is on since 2026-12-29.

## Unverified

- The redesign on the user's iPhone Duo. Two screenshots of the old version confirm the phone and its strip. Insets were only simulated here.
- Live `style` and `lookup`.
- Studio shots beyond one piece. The gray sweatshirt came back transparent, whole, front view, no hanger, with its contrast panels kept. The other 6 test photos have not been run.
- Anything in Safari or on an iPhone: the worker, the model, file picking, storage limits, and saving a backup file from a Home Screen app. WebKit could not be installed in the build environment.
- Backup size and memory with 100 or more photographed pieces.
- Weather by location (Open-Meteo).
