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

## In progress

Nothing.

## Next

SPEC.md is approved. Start at item 1. Items 1, 2, 5 to 10, 12 to 15 and 18 to 21 can be built and tested with stand-ins while the blocked items wait.

## Blocked

- Items 3 and 4: the server function can't see `GEMINI_API_KEY`. The user says it was added, but the free `ping` action returned `key: false` on 5 tries on 2026-12-29. Likely a different name or a different Supabase project. Recheck with `ping` before asking again.
- Items 22 and 23, and any check of the hosted site: GitHub Pages is still off (`has_pages: false`, 2026-12-29).

## Unverified

- The server function's Gemini actions have never run. `ping` works from the workspace, and a missing access code gets a 401 (2026-12-29). Deployed version 1 matches the repo file.
- The Gemini request fields, model names and transparent background come from docs and articles, not a real response.
- Studio shot quality, color accuracy, speed and real cost.
- Anything in Safari or on an iPhone: the worker, the model, file picking, storage limits, and saving a backup file from a Home Screen app. WebKit could not be installed in the build environment.
- Backup size and memory with 100 or more photographed pieces.
- Weather by location (Open-Meteo).
