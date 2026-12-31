# Spec: prove Valet with 50 real pieces, then make it a stylist

Status: approved by the user on 2026-12-29. Extended the same day at their request: sign-in, store photos, optional shoes and the brand filter (all live), and smart recommendation, a learning loop and visual polish (items 26 to 34). Changed again that day after a review with the user: Settings as a tab, pill controls and motion (33 to 36), the suitcase (37 to 43), a fairer test of the agent (29), and a new order. Adding many is a sturdy upload for any number of photos, not a run of 50 (5, 6, 11, 22): "rather than building an artificial 50 photo upload, I'd just create more robust batch upload function". Changed on 2026-12-30 at the user's request: the morning pick comes next, Style Me goes, and items 44 to 47 are new. Changed on 2026-12-31 after a talk with the user: the morning notification (48) and laundry (49) come next, 50 to 54 wait. This is the only plan. Don't start a separate roadmap file.

## Objective

The user adds as many of their own pieces as they like from an iPhone in one go. Each gets a clean picture and correct details without tapping through them one by one. The closet is easy to search, survives a lost phone, and suggests an outfit for tomorrow from the real forecast.

After that, the suggestions come from something that understands the clothes, the day and where the user is, and get better with use, in an app that is a pleasure to touch. On a trip they come from the packed suitcase, not the closet at home.

## Order of work

Live since 2026-12-30: items 33 to 36, 5 to 8 with 26, 37 to 42, 44, 45 and 47, and 46 with 27 and 28.
Live since 2026-12-31: items 30, 12 to 14, 9 and 10, 31 and 32, 53, and the side-by-side test of 29, which now needs 20 mornings.

1. Item 48: the morning notification. It brings the outfit to the user without opening Valet.
2. Item 49: laundry by itself. Every pick depends on knowing what is clean.
3. Then a pause of about two weeks, until mid January 2027. The user lives with this version, and what the mornings, the side-by-side test and the daily records show decides what comes next. More features at once would hide which change helped. Only faults are fixed in that time.
4. After it, items 50 to 54, each only if its condition is met.

What is left of items 1 to 4, 11, 15 to 25, 34 and 43 fits in alongside, but not in parallel with other work on `css/app.css` or `js/app.js`.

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

Today (swipe, shuffle, wear, undo, build around a piece), Closet (sort, edit, in the wash, remove with undo), adding one piece with cutout, touch up and correction, adding by style number, link or listing page, outfits without shoes, filters by brand and color, sign-in and the cloud copy, whole updates and the repair of a failed start, trips and packing, backup and restore, offline use, light and dark, and full use with no account.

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
27. The morning pick. The user: "What matters the most is giving me recommendations on what to wear each morning based on weather and occasion". Today opens with it already there.
    - One Gemini call a day (`gemini-3.8-flash`), not a chain of steps, made on the server early in the morning, in the home city's time (item 44) or the trip city's.
    - It is given small photos of the clothes with their profiles, the day's forecast, recent wears, the user's style (item 46) and, later, what was learned (item 31). On a trip it is given only what is in the suitcase.
    - It returns a ranked few for each of Work, Casual and Evening, with a one-line reason each, kept for the day. Changing the occasion needs no new call.
    - If there is no pick yet when Valet opens, the rules answer at once and the pick is asked for in the background. It never replaces an outfit the user has touched or logged. At most 3 calls a day, retries included.
    - Style Me is removed: its button, sheet and server action. The user: "Why do we need style me? I don't even see that in the app".
    - Needs a database migration for the schedule and the stored pick, and a deploy. Each needs the user's yes.
28. The rules in `js/engine.js` stay underneath. They answer when offline, signed out or when the agent fails, and they check the agent: only clean pieces that exist and are at hand, a top and a bottom, nothing absurd for the weather or the occasion. A pick that no longer fits, because a piece went to the wash or the forecast moved, is skipped for the next one. Test: a stand-in agent that returns bad outfits never reaches the screen.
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

Personal
44. Settings has a home city. The user: "user should be able to define home city in the settings". It uses the city search of item 37. It decides where the morning pick is for, and what counts as being away. Until it is set, Valet asks for it once instead of guessing home from the phone's location, and a guess made earlier is dropped. It syncs with the account, as a city and never as a position. Test: set at home, then opened far away with no trip, Valet asks about a suitcase. Opened for the first time while traveling, it doesn't take that place for home.
45. Settings has the user's first name. The user: "user should put in name and AI should use that to personalize the app experience but with same visual hierarchy". Today greets with it. Changed on 2026-12-30, the user: "First name should be more personalized welcome like 'Welcome back, (name)' or 'it's gonna be a chilly day, (name)' with day, date, weather", and of two mockups they chose the one where the number leads: the date, the temperature, then one line such as "A chilly day" and the name. The line is true: it comes from today's forecast for the home city, for the trip's city on a trip, or for the phone's location when that is allowed. Without one from today it is "Good morning". "Welcome back" is only for a return after four days or more, or from a trip. Simple rules write it, not Gemini. Elsewhere the name appears in lines that are there already (questions about a suitcase, empty screens). At most once per screen. The clothes stay the first thing seen, and are not covered. Without a name every sentence still reads well. Test: every pose with a long name, and with none. It lives in the account and on the phone, never in the repo, and is sent to Gemini only as a first name.
46. My Style, in Settings. The user: "user should define their styling preference and AI should use that to recommend, or AI should pick up on it based on closet". One short text the user can write or change. When it is empty and there are at least 10 pieces, Gemini drafts it from the closet, marked as a suggestion that the user can keep, edit or clear. What the user wrote is never overwritten. The morning pick follows it, and says so when it decided the outfit. Later the habits of item 31 are shown under it, apart from it. Test: two opposite styles with the same closet and day are both passed on, and give different picks from a stand-in. The user judges the real ones.
47. Clothes are called what a person would call them. The user: "the name of clothes should be more easy to identify for humans like 'Levi's dark navy jean'". Brand, then color or wash, then type, as in "Levi's Dark Navy Jeans". Without a known brand, the rest. No two pieces share a name: what tells them apart is added (fit, fabric or wash). The brand is not repeated on the piece's own sheet. Pieces already in the closet get this too, with no new photo and no lost edits. A name the user typed is never changed. Long names wrap to two lines in every pose and are never cut off in a way that hides the type. Test: brand known, unknown, already in the name, spelled with and without accents, and two pieces that would get the same name.

Next. Approved by the user on 2026-12-31: "let's update our spec with this", after a talk about the ideas of the night before.
48. The morning notification. At an hour the user sets, the weather and the outfit appear on the lock screen. Tapping it opens Today with the right occasion.
    - Off until it is turned on in Settings, where iOS asks for permission after that tap. Hours 5 to 10, by the clock of the home city, or of the trip's city on a trip.
    - The outfit planned the evening before goes first, then the morning pick. Without either it gives the weather and asks to open Valet. Once a day at most, and none when the day is already logged.
    - On a morning with the side-by-side test it never tells which outfits there are, or whose.
    - Built and tested against stand-ins on the branch `agent/notification`, from an older state. It has to be brought onto `agent/work` and reviewed again. Needs a new secret in Supabase, a deploy and a try on the user's iPhone. Releasing it needs the user's yes, like everything.
    - Done when the user has received it on the locked iPhone on three mornings in a row, and a tap opened the right outfit.
49. Laundry by itself. A piece goes to the wash after a number of logged wears that fits its type: tops 1, sweaters and hoodies 3, trousers, jeans and shorts 5, coats, jackets, blazers and shoes never.
    - It goes the day after its last wear, so an outfit logged today stays on screen. One tap says "Still Clean", and the count starts again. Undo of a wear takes it back too.
    - The numbers can be changed per type in Settings, because people differ. That is also where it is turned off.
    - "In the Wash" on a piece and "All Clean" in the Closet exist already and stay. Bringing back starts the count again.
    - Trips keep their own rules (41 and 42), and the count goes on after unpacking. Works offline and with no account. The morning pick and the notification leave out what is in the wash, as they do now.
    - Test: made-up weeks of wears give the right pieces in the wash, also with Undo, a late "Worn yesterday?", two outfits on one day, two phones and a trip.

Later. The user agreed to wait with these. Each has a condition, and needs their yes before it is built.
50. "Something Else" on "Worn yesterday?" lets the user say what they wore, by putting it together on Today. Without it a wrong day stays empty. Condition: the daily records show that the answer is often No.
51. Forgotten clothes: a piece not worn for 60 days that suits this week's weather appears as one of the day's suggestions, and the reason says so. No report. Condition: about 40 pieces in the closet.
52. What the morning pick cost this month, as one line in Settings, from its own log of tokens. Condition: the real cost turns out far from the estimate of 4 cents a pick. Until then it is read from the log.
54. More than three photos at once in a large batch. Twelve photos take 48 seconds now, and the three requests at a time are what limits it. Condition: a look at Gemini's limits, and a user who adds large batches.
A piece opening beside the grid is part of item 20. How to build it is in DECISIONS.md.

Live since 2026-12-31, built from the leftovers list:
53. A trip's city, dates, length and type can be changed after it is made, with Undo. Days that were worn stay covered.

## Needed from the user

- For items 44 to 46: home city, first name, and a style text or a yes to the suggestion. Entered in the app, not in chat or the repo.
- For item 4: your 7 test photos, attached again.
- For item 25: 10 style numbers or links from brands you wear.
- For item 43: at least 4 or 5 work tops and 2 pairs of pants in Valet before the trip.
- Your own photos, added from the iPhone in batches of any size, for items 11 and 22.
