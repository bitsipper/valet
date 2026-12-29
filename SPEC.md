# Spec: prove Valet with 50 real pieces

Status: approved by the user on 2026-12-29.

## Objective

The user adds 50 of their own pieces from an iPhone in one go. Each gets a clean picture and correct details without tapping through them one by one. The closet is easy to search, survives a lost phone, and suggests an outfit for tomorrow from the real forecast.

## Constraints

- Keep the current stack: static files, no build step, one server function. Test tools may be dev dependencies only.
- A studio shot is good enough when color and shape are right. Small details may drift.
- Photos sit in a private Supabase bucket and are reachable only through the server function with a valid access code.
- iPhones pause a web app when it closes or the phone locks. Adding many photos must survive that, but it only moves forward while Valet is open.
- iPhone Duo sizes are the Safari sizes published in October 2026. Size inside a Home Screen app may differ, so layouts respond to the space they have and never to a device name. Safari's fold detection is off by default, so nothing may depend on it.
- The repo is public. No photos of the user's clothes, access code or keys in it. Tests use drawn garments.

## Standing permissions for this spec

- Deploy the `valet` server function and its database changes, without asking. Deleting the user's data still needs a yes.
- Merge `agent/work` to `main` once the reviewer has passed the items in the merge.
- Spend up to $5 in total on Gemini for testing, counted from `daily_usage`. The user's own use doesn't count.

## Out of scope

Accessories, dresses, smarter styling, calendar links, trip changes beyond fixing F2, sharing, other users, selling or shopping features.

## Must keep working

Today (swipe, shuffle, wear, undo, Style Me, build around a piece), Closet (sort, edit, in the wash, remove with undo), adding one piece with cutout, touch up and correction, adding by style number, trips and packing, backup and restore, offline use, light and dark, and full use with no access code.

## Acceptance items

Foundation
1. `npm test` runs logic and browser tests from a fresh clone, and `npm run lint` passes. Both are in CLAUDE.md. Tests cover each line of "Must keep working".
2. F1, F2 and F3 from PROGRESS.md are fixed. Each has a test that fails on 72016fd and passes now.

Live Gemini
3. Tag, studio, style and lookup each return a valid result from the deployed function with the real key. Evidence: the responses, and rows in `daily_usage`.
4. On the user's 7 test photos, at least 6 studio shots show the whole piece from the front with no hanger, hand or background, and the main fabric color is within 0.06 (OKLab distance) of a reference sampled from the photo. The user confirms by eye.

Adding many
5. Choosing 50 photos saves every readable one with no further taps. Test: 50 files with 1 unreadable gives 49 pieces and 1 listed problem.
6. Closing or reloading partway loses nothing and duplicates nothing. Work continues when Valet opens again. Test: reload after 10 of 50, end with the same 49.
7. Pieces that need a look are collected in a review list with a count. A piece is listed when its studio shot failed, its color differs from the photo by more than item 4 allows, or its type is missing. Accepting or fixing it removes it from the list.
8. When a studio shot fails, the piece is saved with its cutout and can be retried from the review list.

Organized
9. The closet groups pieces by type (jeans, sweaters, coats and so on), and can be narrowed by color and by warmth, alone or together.
10. Search finds pieces by name, brand, type or color as the user types.
11. Of the user's 50 pieces, at least 48 land in the right category and 45 in the right type without correction. Evidence: count of the user's edits.

Tomorrow
12. Today has a Today and Tomorrow choice. Tomorrow uses the forecast for the phone's location, 8 AM to 8 PM feels-like average, and shows rain when it is likely. Test: a stand-in forecast changes the outfit.
13. If location or the forecast is unavailable, the app says so and the temperature slider still works.
14. An outfit chosen for tomorrow is saved, and is what Today shows the next day.

Cloud copy
15. Adding, editing, wearing, planning a trip and removing all reach the cloud on their own. Changes made offline are sent later. Test: go offline, edit, reconnect, compare.
16. On a fresh browser, entering the access code brings back the same pieces, photos, wears and trips.
17. Without a valid access code, the tables and the photo bucket return nothing. Test: direct requests with the public key.

iPhone Duo
18. Today, Closet, Trips and every sheet work at 382x580 and 594x368 (closed), 669x867 and 951x585 (open), and 385x585 (side by side): nothing overlaps or is cut off, the main button is on screen, and touch targets stay at least 44px. Test: a browser test at each size, with screenshots for the reviewer.
19. When the screen is short and wide, the tabs and the add button move to the side, as system bars do on iPhone Duo. Order and actions stay the same in every pose.
20. When open, Closet shows an even number of columns, a tapped piece opens beside the grid instead of over it, and no garment or button sits on the center line where the phone folds.
21. Opening or closing the phone keeps the outfit, the open sheet, typed text, scroll position and any photos being processed. Test: resize between closed and open during each.

On the phone
22. On the user's iPhone, from the Home Screen, 50 photos are added in one sitting with no crash. The user reports the time taken and any problems.
23. The next evening, the user opens Valet and gets an outfit for tomorrow that matches their own forecast app within 5°.

## Needed from the user

- `GEMINI_API_KEY` in Supabase, and GitHub Pages turned on.
- `tojmshajldcwlxrvjqeg.supabase.co` allowed under Settings, Capabilities on claude.ai, so live checks can run from the workspace.
- Which iPhone you use. If it is not an iPhone Duo, items 18 to 21 are proven in a resized browser only.
- 50 photos added from the iPhone for items 11 and 22.
