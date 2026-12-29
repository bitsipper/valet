# Progress

Updated 2026-12-29. Branch `agent/work`, created from `main` at 72016fd.

## Baseline (at 72016fd)

The repo has no tests and no lint. These results came from throwaway browser scripts (Playwright, Chromium only) that are not in the repo.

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
| Function finds the Gemini key even when its saved name has a trailing space | 95ce654 | Deployed as version 6. `ping` returns `key: true`. First real calls on 2026-12-29: tag 200 in 2.0 s, studio 200 in 9.4 s |

## In progress

Nothing. Item 3 is partly shown: tag and studio work live, style and lookup have not been tried.

## Next

SPEC.md is approved. Start at item 1. Items 1, 2, 5 to 10, 12 to 15 and 18 to 21 can be built and tested with stand-ins while the blocked items wait.

## Blocked

- Items 22 and 23, and any check of the hosted site: GitHub Pages is still off (`has_pages: false`, 2026-12-29).

## Unverified

- The user's screenshot shows Safari's side controls, so their phone appears to be an iPhone Duo. Not confirmed. It would let items 18 to 21 be checked on the device.
- Live `style` and `lookup`.
- Studio shots beyond one piece. The gray sweatshirt came back transparent, whole, front view, no hanger, with its contrast panels kept. The other 6 test photos have not been run.
- Anything in Safari or on an iPhone: the worker, the model, file picking, storage limits, and saving a backup file from a Home Screen app. WebKit could not be installed in the build environment.
- Backup size and memory with 100 or more photographed pieces.
- Weather by location (Open-Meteo).
