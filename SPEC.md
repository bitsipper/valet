# Spec: prove Valet with 50 real pieces, then make it a stylist

Status: approved by the user on 2026-12-29. Extended the same day at their request: sign-in, store photos, optional shoes and the brand filter (all live), and smart recommendation, a learning loop and visual polish (items 26 to 34). Changed again that day after a review with the user: Settings as a tab, pill controls and motion (33 to 36), the suitcase (37 to 43), a fairer test of the agent (29), and a new order. Adding many is a sturdy upload for any number of photos, not a run of 50 (5, 6, 11, 22): "rather than building an artificial 50 photo upload, I'd just create more robust batch upload function". This is the only plan. Don't start a separate roadmap file.

## Objective

The user adds as many of their own pieces as they like from an iPhone in one go. Each gets a clean picture and correct details without tapping through them one by one. The closet is easy to search, survives a lost phone, and suggests an outfit for tomorrow from the real forecast.

After that, the suggestions come from something that understands the clothes, the day and where the user is, and get better with use, in an app that is a pleasure to touch. On a trip they come from the packed suitcase, not the closet at home.

## Order of work

1. Items 33 to 36: Settings as a tab, pill controls, motion. One small release.
2. Items 5 to 11 with 26: many photos at once, each with its profile, then finding things in a full closet. 8 pieces make 8 outfits for any given weather, too few for any stylist to choose from.
3. Items 12 to 14, 30 and 37 to 43: weather by place, the suitcase, and recording. They share the same weather work, and what was packed is part of the record. Recording waited because the user starts using it once more photos are in.
4. Items 27 to 29: the daily agent and its test.
5. Items 31 and 32: learning.

Items 1 to 4, 15 to 21, 24 and 25 fit in alongside, but not in parallel with other work on `css/app.css` or `js/app.js`.

## Constraints

- Keep the current stack: static files, no build step, one server function. Test tools may be dev dependencies only.
- A studio shot is good enough when color and shape are right. Small details may drift.
- There is one owner, who signs in with email and password. The closet and its photos sit in Supabase, reachable only with the owner's sign-in, enforced by the database. The access code only makes that account or replaces a forgotten password.
- The phone works alone. The cloud copy, Gemini and the stylist are additions, never requirements.
- An outfit needs a top and a bottom. Shoes and a layer are optional.
- A store's own picture is used as it is. Nothing is redrawn unless the user asks. Stores that refuse apps are not worked around.
- iPhones pause a web app when it closes or the phone locks. Adding many photos must survive that, but it only moves forward while Valet is open.
- iPhone Duo sizes are the Safari sizes published in October 2026. Size inside a Home Screen app may differ, so layouts respond to the space they have and never to a device name. Safari's fold detection is off by default, so nothing may depend on it.
- The repo is public. No photos of the user's clothes, access code or keys in it. Tests use drawn garments.

## Standing permissions for this spec

- None for releases. Merging to `main`, deploying the `valet` server function and changing its database each need the user's yes, every time.
- Spend up to $5 in total on Gemini for testing, counted from `daily_usage`. The user's own use doesn't count.

## Out of scope

Accessories, dresses, calendar links (looked at again if the user skips confirming the bag on 2 of their first 3 trips), suggesting pieces the user doesn't own, sharing, other users, selling or shopping features. Also a dev copy of the app: the user wants one when Valet becomes more than a pet project, not before.

## Must keep working

Today (swipe, shuffle, wear, undo, Style Me, build around a piece), Closet (sort, edit, in the wash, remove with undo), adding one piece with cutout, touch up and correction, adding by style number, link or listing page, outfits without shoes, filters by brand and color, sign-in and the cloud copy, whole updates and the repair of a failed start, trips and packing, backup and restore, offline use, light and dark, and full use with no account.

## Acceptance items

Foundation
1. `npm test` runs logic and browser tests from a fresh clone, and `npm run lint` passes. Both are in CLAUDE.md. Tests cover each line of "Must keep working".
2. F1, F2 and F3 from PROGRESS.md are fixed. Each has a test that fails on 72016fd and passes now.

Live Gemini
3. Tag, studio, style and lookup each return a valid result from the deployed function with the real key. Evidence: the responses, and rows in `daily_usage`.
4. On the user's 7 test photos, at least 6 studio shots show the whole piece from the front with no hanger, hand or background, and the main fabric color is within 0.06 (OKLab distance) of a reference sampled from the photo. The user confirms by eye.

Adding many
5. Choosing any number of photos saves every readable one with no further taps, while the closet stays usable. Photos already in the closet are skipped. Test: 50 files with 1 unreadable gives 49 pieces and 1 listed problem.
6. Closing or reloading partway loses nothing and duplicates nothing. Work continues when Valet opens again. No connection, a busy server, a daily limit or a full phone pauses the work and says why, and is never counted as a failed photo. Test: reload at several moments, end with the same pieces.
7. Pieces that need a look are collected in a review list with a count. A piece is listed when its studio shot failed, its color differs from the photo by more than item 4 allows, or its type is missing. Accepting or fixing it removes it from the list.
8. When a studio shot fails, the piece is saved with its cutout and can be retried from the review list.

Organized
9. The closet groups pieces by type (jeans, sweaters, coats and so on), and can be narrowed by brand, by color and by warmth, alone or together.
10. Search finds pieces by name, brand, type or color as the user types.
11. Of the user's first 50 pieces, however many sittings that takes, at least 48 land in the right category and 45 in the right type without correction. Evidence: count of the user's edits.

Tomorrow
12. Today has a Today and Tomorrow choice. Tomorrow uses the forecast for the phone's location, 8 AM to 8 PM feels-like average, and shows rain when it is likely. Test: a stand-in forecast changes the outfit.
13. If location or the forecast is unavailable, the app says so and the temperature slider still works.
14. An outfit chosen for tomorrow is saved, and is what Today shows the next day.

Cloud copy
15. Adding, editing, wearing, planning a trip and removing all reach the cloud on their own. Changes made offline are sent later. Test: go offline, edit, reconnect, compare.
16. On a fresh browser, signing in brings back the same pieces, photos, wears and trips.
17. Without the owner's sign-in, the tables and the photo bucket return nothing. Test: direct requests with the public key, and as a signed-in stranger.

iPhone Duo
18. Today, Closet, Trips and every sheet work at 382x580 and 594x368 (closed), 669x867 and 951x585 (open), and 385x585 (side by side): nothing overlaps or is cut off, the main button is on screen, and touch targets stay at least 44px. Test: a browser test at each size, with screenshots for the reviewer.
19. When the screen is short and wide, the tabs and the add button move to the side, as system bars do on iPhone Duo. Order and actions stay the same in every pose.
20. When open, Closet shows an even number of columns, a tapped piece opens beside the grid instead of over it, and no garment or button sits on the center line where the phone folds.
21. Opening or closing the phone keeps the outfit, the open sheet, typed text, scroll position and any photos being processed. Test: resize between closed and open during each.

On the phone
22. On the user's iPhone, from the Home Screen, a batch as large as they naturally take is added with no crash. The user reports how many, the time taken and any problems.
23. The next evening, the user opens Valet and gets an outfit for tomorrow that matches their own forecast app within 5°.

Store photos
24. A style number, a product link and a listing page each bring in the store's own photo, from a real store, through the deployed function. With no photo, the app says so.
25. The user tries 10 pieces from brands they wear. At least 7 arrive with the right photo. If fewer do, record which stores refuse and decide with the user what replaces this.

Smart recommendation. The user: "rather than doing rule based, having a lightweight agent understanding my clothes and making recommendation based on context"
26. Each piece gets a short profile from its photo (fit, fabric, weight, texture, what it suits, what to avoid), made once, in the same request that reads its type and color when it is added, stored with the piece and synced. Pieces added before this get one too.
27. Today opens with the agent's pick already there: one Gemini call a day, not a chain of steps, given the profiles, forecast, recent wears and what was learned. It returns a ranked few for each of the three plans, with a reason each, kept for the day, so changing the plan needs no new call. It runs on the server early in the morning, where the user is that day: their home city, or the trip's city. Only the city is stored, never a position.
28. The rules in `js/engine.js` stay underneath. They answer when offline, signed out or when the agent fails, and they check the agent: only clean pieces that exist, nothing absurd for the weather. Test: a stand-in agent that returns bad outfits never reaches the screen.
29. Over 20 mornings, Today shows the agent's first pick and the rules' first pick side by side, in random order and without saying which is which. The agent stays if the user chooses it on at least 15. Mornings when both are the same, or neither is worn, don't count. Alternating by day was dropped: with 10 mornings each it would miss a real 70% against 40% about three times in four.

Learning loop. The user: "Recommendation learning loop"
30. One record per day, synced: what was suggested and by whom (rules or agent), swaps with from and to and an optional reason (too warm, too dressy), shuffles, what was worn, temperature, plan, place, and which pieces were clean and at hand. If nothing was logged, the next morning asks once "Did you wear this?". Days with sample clothes are left out. Needs a new record kind, so a small database migration. Test: a day of swiping, shuffling and wearing gives the right record, also offline.
31. A short written summary of habits, refreshed weekly by Gemini from those records, is given to the daily call. Small nudges do the same for the rules. About 30 choices a month is too few to train a model, so none is trained. The user can read, correct and clear the summary.
32. A habit shown for two weeks changes the suggestions and the reason says so. Clearing it puts them back. One of the picks is always a deliberate stretch. Trip days count, judged against what was in the suitcase, and habits for work and for leisure are kept apart. Pieces packed but not worn count too. Test: made-up histories.

Visual polish. The user: "Visual enhancement on buttons, animation, etc. to make it more appealing"
33. Buttons press like objects, outfits arrive piece by piece and settle, logging a wear has a clear moment, a piece grows from the grid into its sheet, and sheets, filters and tabs share one rhythm: one small set of springs that pick up the finger's speed, can be interrupted, and close as well as open. Black, white and glass stay, color comes from the clothes, motion answers a touch, and reduced motion is respected.
34. Checked in every iPhone Duo pose, light and dark, and smooth on the user's phone. The user confirms it against the reference: a card opening in Apple Wallet.
35. Settings is a fourth tab, in the side column on iPhone Duo and in the bottom bar elsewhere, in every pose, clear of the clock and camera strip. It is a page, not a sheet. The user: "settings only available in closet but it should be available as side bar for iPhone Duo and nav bar for normal iPhone".
36. Every control (buttons, segmented controls, one-line fields, menus) is a pill. Rounded rectangles are for things that hold content. The user: "some of the buttons are rectangle, but it should be a rounded edge rectangle or pill that fits iPhone design principle".

Suitcase. The user: "when I'm traveling, it should choose from my 'suitcase' rather than closet. It should allow me to 'pack suitcase' in the app, and log where I'm going so you can pull weather for that city to help me pack". Every piece is in one place: at home, in the suitcase or in the wash.
37. A new trip asks for a city, the leaving date, the length, and business or leisure. Business starts at 3 work days and no evenings, leisure at 4 casual days and one evening. Any day can then be changed on its own: work, casual, or with an evening. Trips made before this still open. "Repeat Last Trip" fills in a city already visited.
38. The city brings its own forecast for each day of the trip. Beyond the 16 days a forecast covers, it shows what is usual there and says so, then refreshes when the trip comes within reach. With no connection, the temperature can be set by hand.
39. Valet proposes an outfit per day and the smallest bag that covers them, for each day's own weather. Pieces can be swapped, added or left out. "Everything's In" or ticking pieces one by one puts them in the suitcase. Carry-on is assumed: two pairs of shoes at most, counting the pair worn.
40. From the leaving date to the return date, Today suggests only from the suitcase, for the trip's city, and says so. Dates decide, and the phone's location only confirms: far from home with no trip, it asks. If the bag was never confirmed, it asks before suggesting. Test: with a packed bag, no piece from home reaches the screen.
41. A top worn on the trip isn't suggested again on it. Bottoms, layers and shoes are. "Staying Longer" adds days, and "Left It at Home" takes a piece out of the suitcase.
42. After the return date, one tap on "Unpack" sends worn pieces to the wash and the rest back to the closet. A second trip can be planned while one is under way, and pieces still away or in the wash are not proposed for it unless they will be back in time.
43. On the user's next real trip, they pack from Valet, dress from it each day and unpack, and report what was wrong.

## Needed from the user

- For item 4: your 7 test photos, attached again.
- For item 25: 10 style numbers or links from brands you wear.
- For item 43: at least 4 or 5 work tops and 2 pairs of pants in Valet before the trip.
- Your own photos, added from the iPhone in batches of any size, for items 11 and 22.
