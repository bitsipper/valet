# Decisions

Newest first. Each entry says what supports it. "Reason not recorded" means the repo shows the choice but not why.

## 2026-12-31: How the push key was entered
- The user enters secrets in Supabase themselves. To keep the key out of chat, it was made on their phone by a small private page with the same code as `supabase/push-key.mjs`, and pasted from there. The function accepted it, and the phone's address reached the account.

## 2026-12-31: The tabs were sometimes at the bottom on a closed iPhone Duo
- Seen by the user, with two screenshots of the same minute: tabs in the strip once, at the bottom once. In the second the card kept clear of the strip, so the styles knew the inset, but `fit()` had measured before it was there. It ran at the start and on resize only, and iOS sends no resize when only the insets change. Reproduced in Chromium with the inset arriving 50 ms after the start.
- The other screenshot had no greeting. That happens here when the first measurement is made in a very narrow window and the real size comes without a resize. Whether it was that on the phone is likely, not proven.
- Now `.probe` covers the whole screen with the four insets as its padding, and a ResizeObserver on it calls `turned()`. So the free part of the screen itself is what is watched, whatever iOS says or doesn't say. No timer, no second look after a while.

## 2026-12-31: The function is deployed by commit, not by upload
- The connector takes 64 KB per call as exact files, and the function has grown to 240 KB in 18 files. The rest would have been retyped by the model, sign-in and spending caps included. So the deployed file is one line that imports the entry from this public repo at a full commit id. A commit can't change, so what runs is what was reviewed.
- Checked before: all 18 files on GitHub had the same hash as here, and Deno resolved every import. After: version 11 started in 41 ms and refused a GET with 405, as it should.
- Version 11 runs commit 3832630. GitHub is needed only while deploying, as far as Supabase describes it: the modules are bundled then.
- Packing everything into one small file was measured (104 KB) and still didn't fit.

## 2026-12-31: Laundry by itself (item 49)
- Nothing is stored for it. What is in the wash follows from the wears and from `clean`, the moment a piece last came back. A flag set by the phone would have been wrong at 4 AM, when the pick is made and no phone was opened since yesterday. It also makes Undo, late answers and two phones right without any code for them.
- Counting begins on the day this version first opens (`since`), or old wears would send half the closet to the wash at once. The phone begins at once, also offline, and marks that as `fresh`: once the account is read, its start and its numbers come first, and only what the user changed on this phone meanwhile stays (`joined()`). Waiting for the account was tried first, and failed the review: a number changed in that moment left the counting off for good.
- Turning it off brings back what went by itself. Turning it on again counts from that day.
- What is closed into a suitcase counts as washed if it was due by the next day, because "what goes into a suitcase came out of the wash" was the rule already. So does everything that goes after a single wear. The rest keeps its count.
- Tomorrow leaves out what goes to the wash tonight. So the old way out, suggesting today's shirt again when there is no other, is left for types with a higher number. The test for swiping it in now runs with laundry turned off, where that still holds.
- Today says "In the wash" with Still Clean only for types that go after more than one wear, on the first day. A line about every shirt every morning would be noise. On the piece it is always there.
- With few tops this empties the closet within a week, so Today got a screen for it: "Every top is in the wash", with All Clean. Before, it said that the closet was almost empty.
- Only washable types can be changed in Settings. SPEC says that coats, jackets, blazers and shoes never go.
- A slip on "In the Wash", on and off again, also starts the count again. That is what SPEC says about bringing back, and telling a slip from a wash would need a guess.
- The server reads 181 days of wears instead of 45, and the phone counts no further back either, so both see the same.

## 2026-12-31: The morning notification, brought up to the release (item 48)
- `plannedOn()` moved to `js/pick.js`, so phone and server can't read two different records again. It gives the same record as before on 396 days in a row.
- Fixed besides the known fault: a deliberate stretch could have been the outfit in the notification, though Today never begins with one, and the count of the test missed mornings on which the coat or shoes were changed.
- On every morning of the side-by-side test it says one sentence: "What to wear today is ready. Tap to see it." The branch said either "Two outfits are ready" or "Your outfit is ready". Whether there are two depends on what the phone showed the evening before, which the server can't know, so it could have been untrue. The price: until the 20 mornings are done, the outfit itself isn't on the lock screen. The sheet says so.
- Signing out waits up to 4 seconds until the account has forgotten the phone's address. The reviewer found that it stayed there. The push service would then have been the only thing that stops the server.
- A tap on a trip no longer saves the occasion as the usual one at home.

## 2026-12-31: What comes after the overnight release
- The user asked for the ideas of the night, and took the recommendation: the notification, then laundry, then about two weeks of use before anything else.
- Laundry goes before "Something Else", because every pick depends on what is clean, and at home the user has to mark that by hand. "Something Else" only pays off if they often wear something that wasn't suggested, and the daily records will tell.
- Forgotten clothes wait for about 40 pieces: with 13 there is little to forget. The cost line waits, because the log already has the number.
- The pause is there because several new things at once would hide which one helped.

## 2026-12-31: Overnight build. Recording, tomorrow, the side-by-side test, learning, speed (items 30, 12 to 14, 29, 31, 32)
Built on `agent/work` while the user slept. Nothing of it was live when this was written. Their answers beforehand: hold the database change too, build the best new ideas as well, add ideas to SPEC.md marked Proposed.

The first real picks (2026-12-30, 22:36 to 22:40)
- The first call died after 110 seconds without an answer, the second took 40. Eight pieces were in it. So the thinking level is now "low" (this model's default is "medium", and Google says thinking raises latency and tokens, but gives no numbers). "minimal" is an error on this model. If the outfits get worse, it is one word in `ask` in `index.ts`.
- The first scheduled pick (2026-12-31, 4:08) took 92 seconds for six pieces and was good. So nothing cuts an answer short: one try of up to 115 seconds, on the phone too. Two shorter tries were built first and would have thrown that answer away. Only an early failure at Google is tried again, on the phone, and it counts as a call. The schedule's second try is the next hourly ring, because an immediate one would hit the same outage.
- The claim was released before the pick was saved, so an overlapping call could pay twice. It saves first now.
- One log line per pick (`pick {...}`) with duration and tokens. That is how cost gets measured.
- Not used: a response schema (no speed gain documented), a cap on output (cuts off paid answers), another model as fallback (it would blur item 29).
- Counting wrong access codes was built and taken out. Ten anonymous guesses an hour would let a stranger block a password reset for as long as they like, and a long random code can't be guessed anyway. If the code is short, make it longer.

Recording (30)
- Each phone writes its own record, `<day>.<phone>`, so two phones can never overwrite each other. `whole()` in `js/days.js` reads a day from all of them.
- The records live inside the phone's `meta` store, so its database stays at version 2. A new store needs an upgrade that was never tried on Safari.
- They are sent last and never count as unsaved. If the database refuses them, they wait, and everything else still goes. So migration 0004 and the app can go live in either order.
- Swiping past six tops is one swap, from the first to the one that was kept. "Why?" offers only reasons that the two pieces make plausible.
- "Worn yesterday?" waits behind the questions about a suitcase and the home city, asks once, up to seven days back.

Tomorrow (12 to 14)
- The date is the control. A second row or a pill pair took room from the clothes in the small poses.
- The outfit for tomorrow is a settings record of its own, because the main settings are sent whole. There are two, `planned0` and `planned1`, on alternating days: with one, choosing for tomorrow erased today's, and the next morning's question logged an outfit never worn (found by the reviewer). The next day it goes ahead of the pick and the rules. If it no longer works, Today says why.
- Gemini isn't asked about tomorrow. The rules suggest, the user chooses.

The side-by-side test (29)
- A morning counts only when the chosen outfit was also logged as worn. That follows SPEC ("neither is worn" doesn't count) and cancels mis-taps.
- Sides follow from the date and the occasion and are not stored, so every phone shows the same. For the rest of that day the occasion shows no "Today's pick" and no reason from Gemini, because that would teach whose taste is whose.
- On by default, one tap to skip, a switch in Settings, and it ends by itself after 20. The score is not shown before.
- The pair is decided once a morning. If the rules' outfit was seen alone first, or on the evening before under Tomorrow, there is no pair, because its owner would be known. The price: someone who looks at tomorrow every evening needs far longer than 20 mornings.
- A win counts only if the top and the bottom that were worn are the same.

Learning (31, 32)
- Only what the user changed counts, against what was at hand. Wearing what was suggested teaches nothing, or Valet would learn from itself.
- A habit needs eight days that show it, over at least 14 days, and enough proof. In simulations of people who choose at random, 0 to 4.5% got a false habit in a month (5.5% for someone who changes everything every day).
- What that costs: a clear habit is found in four to six weeks, a 75/25 leaning often is not (15 to 98%, by kind). Lower bars would invent habits. At one choice a day more can't be had honestly.
- Clearing starts afresh: earlier days never count again. The user's own words are never overwritten.
- The weekly summary runs only on a ring where the pick had nothing to do. Every sentence is checked against the evidence, and a bad one is replaced by a plain rule sentence.

Speed
- Measured with the page slowed four times, on made-up closets. The grid drew 1100 px pictures in boxes of 190. Now it uses copies of 600 px that stay on the phone: slow frames while scrolling went from 18 to 4% at 60 pieces.
- The copies sit in `meta` as `grids/<photo>`, so sync and backup never see them.
- The studio shot no longer waits for the cutout. One or two photos finish sooner (14.7 to 12.3 s for two). Twelve do not: there the limit is three requests at once. An early single run said 23%, which didn't hold.
- Left alone: the cutout model (2.6 s a photo). Threads need headers that GitHub Pages can't send.

The closet (9, 10) and trips
- By Type is the order from the start, another one that was chosen is kept on that phone. Headings go away while searching, or the ranking would be lost.
- Search opens in the title row and the filters share one line that scrolls, so the clothes stay where they are.
- Change Trip: a trip must go on covering every day that was worn from its suitcase. Outfits the user made stay unless their day goes or the new weather rules them out, and then the app says so.
- A piece opening beside the grid (item 20) was not built. Way: shrink the grid to the left page while a piece is open, no dimming, a tap on another piece switches. The risk is the picture that flies from the grid.

The morning notification (item 48) is on the branch `agent/notification`, finished against stand-ins. It is kept out of this release because only the iPhone can prove it (permission, delivery, what a tap opens), and because it adds a secret and five files to the function that makes the morning pick.

## 2026-12-30: The morning pick and My Style (items 46, 27 and 28)
- Released the same evening after the user's yes. They asked whether this is a real agent that gets better: it understands the clothes, it is one call a day and not a chain of steps, and it doesn't learn yet. So item 30 was moved ahead of 29 and 12 to 14.
- The pick is a settings record that only the server writes. So it reaches the phone with the first read of the account, is there offline, and needs no new table and no second request. Today waits for that read for at most 1.2 seconds, only while no pick is known, so the outfit doesn't change in front of the user.
- The database rings the server function every hour, and the function decides whether it is between 4 and 10 AM where the user is. A fixed UTC hour would be wrong twice a year and on every trip. On the leaving date the clock at home counts, after that the city's. Each ring carries a ticket that works once, so no password is stored anywhere.
- Three calls a day are counted in `daily_usage` by the user's date. The schedule may use two, so the phone always has one left. While a call is under way, for 150 seconds at most, no other can start, so the schedule and a phone never pay for the same pick.
- The model gets small copies (384 px, on gray, or white clothes disappear) that the phone makes and stores beside each picture. The big ones can't be sent: iPhones save them as PNG, 0.7 MB on average and up to 1.9 MB in the live closet, and 50 of them don't fit in one request. The server can't shrink them, because Supabase does that only on a paid plan and a free function has too little computing time. A piece whose copy isn't there yet goes by its description.
- Absurd is judged against what the closet can do: a fault counts only when the rules' own outfit avoids it. Otherwise a small closet would never see a pick on a cold day.
- When the temperature moved by 8 degrees or more, the outfit stays if it still fits, but the reason comes from the rules, because the model's words are about another day.
- **On a trip, an outfit the user put together with Swap goes first. One that Valet planned gives way to the pick.** Before, the planned outfit always came first. The model is told what was planned, for today and the days after.
- What the user writes and what is guessed from the closet are two records, so a guess can never replace their words, also not from another phone. A cleared style stays cleared. A guess is passed on as a guess, and only the user's own words can be named as the reason.
- Changing the style makes a new pick the same day, within the three. A new guess waits for the next morning.
- "Use Gemini" was a switch on one phone. It is now also told to the account, or the schedule would go on sending clothes to Google.
- "Today's pick is on its way" was added, because an outfit that changes by itself without a word looks like a bug.
- The record keeps the pick of the day before. On the way to Asia, tomorrow's is made while it is still today on the phone.
- The function shares `suitcase.js`, `weather.js` and `pick.js` with the app instead of copies, so what is at hand can't be decided in two ways. It means more files per deploy.
- The first review (dad7327 failed) found 9 problems, each fixed and all but the switch below with a test. The main ones:
  - On a trip, any settings record that arrived made Today start over, so a late pick took away what the user had chosen. Now only the main settings do.
  - The first limits for absurd were too wide: a sweater at 95 degrees and no coat at 42 got through. They are now close to what the reason text itself calls light or warm.
  - Signing out didn't stop the schedule. It now rings only while a phone is signed in and one has opened Valet in the last two weeks.
  - A reason named the coat when layers were switched off. When a piece is left out, the rules give the reason, and the model is told about the switch.
  - Clearing the style and taking it back spent two of the three calls. Now nothing is asked for 8 seconds, as long as Undo shows.
- The second review (8161c4d passed) found four smaller things, fixed after it: Google's own limit was retried every 30 seconds and used up the day, tee and shorts were refused as too cold between 62 and 71 degrees, a setting from another phone was missed while a sheet was open, and two calls that overlapped by a second could both be paid.
- Known: signing out without a connection leaves the session on the server, so the schedule can go on for up to two weeks. Turning "Use Gemini" off first stops it. An old backup that holds a style puts that style back.
- "Use Gemini" stays a switch per phone. The last one used decides for the schedule.
- Tests that changed with Style Me: the check of labels and of the message in a sheet now use My Style and New Trip, the one on Gemini being on uses Find It in a Store, the one about a batch leaving the picks alone uses a morning pick, and the one on Style Me's answers became one on `morningPick` and `draftStyle`.

## 2026-12-30: Home city, first name, and what clothes are called (items 44, 45 and 47)
- Names are worked out when they are shown (`js/names.js`), and the saved name stays as it was. So nothing has to be migrated, brands and duplicates sort themselves out as the closet changes, and a wrong rule can be corrected without touching anyone's data. The server function is unchanged.
- A new field `typed` says whose words a name is. Pieces from before it have no such mark, so a name that reads like Gemini's (title case, a color or fabric, a type at the end) is treated as Gemini's, and everything else as the user's. **Known limit: a name the user typed earlier in exactly that style, like "Navy Linen Shirt", gains its brand on screen.** Typing it once more fixes it for good.
- Pieces with one name are told apart by pattern, then lighter or darker, fit, fabric, texture and weight, from the profile of item 26. When nothing differs, the later one gets a number. Two names the user typed alike stay alike.
- When the user corrects a color or type but not the name, the name follows, unless it names two colors.
- The form shows the name a piece will have, so tests that read it now expect the brand in front (screens, signin).
- A long name loses its middle, never its type. It is measured, because no fixed length suits every pose and text size.
- Home is a city the user picks, never the phone's position. The guess of 2026-12-29 is gone, and what older versions stored is deleted at the start. The test for that guess now checks that nothing is learned.
- It asks for the city in the card on Today, in the place of the suitcase line, only with the user's own clothes and only after the account was read. Closing the question without an answer counts as an answer.
- (Replaced the same day by the greeting below.) The first name stood beside the day on Today. It is still in the heading of screens without an outfit, and not in the reason, because there it would come back with every shuffle.
- The first review (d197b77 failed) found that a phone that hadn't read the account yet put an old home back, because every weather change saves the whole settings record. It also found titles cut at 130% text and more, which is tested now. The second (b106b4b) found that one record for name and home had the same problem between the two. So the name, the home and whether it was asked are three records, and a phone only ever sends the one that was changed on it.

## 2026-12-30: The greeting on Today (item 45, changed)
- The user asked for a personal welcome with day, date and weather. Of two mockups (greeting as headline, or number first with the greeting under it) they chose the number first. Item 45 in SPEC.md was rewritten for it, after asking.
- "Welcome back" every morning would mean nothing by the third day. It is said once after four days or more without opening Valet, and on the day after a trip ends.
- The words come from rules in `dayWords()`, because a wrong "chilly" is worse than none, and rules are free, instant and work offline. They always describe the number shown beside them. With no number from today it says good morning, afternoon or evening.
- So Today now gets a forecast on its own when a home city is set. Before, it had one only with the phone's location. "Use My Location" gives the average from 8 AM to 8 PM too, instead of this minute's temperature, as trips do. An outfit is worn all day.
- The forecast stays on the phone. Saving it would rewrite the shared settings at every opening, which is how an old home came back in the first version.
- A temperature set by hand holds until midnight. Before, the phone's location replaced it at the next opening.
- The first review (c4aa17e failed) found the name twice on screens after a trip, an old trip forecast taken for today's, a slow answer for the old home winning over the new one, no forecast after unpacking early, and large letters pushing the clothes off the small iPhone. All are tested now. With very large letters the greeting is left out, because the clothes come first.
- The longest greetings ("Much warmer today") have no room for a name on the smallest iPhone and in Safari on a closed or split iPhone Duo, and then stand without it. From the Home Screen a short name always fits. The test in every pose uses "Much colder today" and allows it on the smallest iPhone only.
- The second review (f86a030) found that dropping an outdated weather answer was taken for a failure, and that a request left hanging overnight blocked the next day's. Both are tested.
- Found on the way: when settings or weather changed and the new outfit had a layer more or less, the page failed to redraw. It could already happen with settings from another phone.

## 2026-12-30: Which model picks the outfit
- Asked by the user: is this real visual intelligence, and should it run on Sonnet or on a cheap model? At that point it was rules. Photos were read once, when a piece was added. Profiles were stored but not used, and Style Me got a text list without photos or profiles.
- Chosen: `gemini-3.8-flash`, once a day. The key is already in place. Estimated $1.15 a month at 50 pieces with the price from January 1, 2027 ($1.50 in, $7.50 out per million tokens). An estimate, not measured.
- Claude Sonnet 5.6 ($2 / $10, estimated $1.50 a month) was the first suggestion, because some Claude plans include monthly API credits. They aren't available here, so it would be a second paid account. Plan limits only apply where the user is signed in to the Agent SDK or `claude -p` themselves, and a server should not hold that sign-in. Source: Anthropic's help article 17154008, read 2026-12-30.
- Meta's Muse Spark 1.3 ($1.25 / $4.25) saves less than a dollar a month. Its $0.10 tier trains on what is sent, and one price tracker says it ended for pay-as-you-go on 2026-12-16.
- Keep the model's name in one place in the function. If the picks lose the 20 mornings test (item 29), trying another model is the first step, before more instructions.
- Style Me goes. The user never found it (an unlabeled wand next to Shuffle), and the morning pick does its job.

## 2026-12-29: The suitcase
- Where a piece is follows from the trips: it is in a suitcase when a trip was confirmed, has it ticked and wasn't unpacked. Nothing extra is stored on the piece, so the two can't disagree, and a trip needs no new record kind and no database change.
- All rules are in `js/suitcase.js`, without a screen, and `wearable()` goes through `bag.pool()`. Swiping, shuffling, Style Me and building around a piece all start from it, so none can bring in a piece from home.
- What is packed counts as gone from home from the moment the bag is closed, also on the evening before leaving.
- A worn top is out for the rest of the trip, but stays available on the day it is worn. When every top was worn, Today says so and offers "Wear One Again" for that day.
- On a trip Today opens with the outfit planned for that day, then other combinations.
- "Everything's In" and ticking the last piece both close the bag. After that, tapping a piece asks whether it is really there, so a stray tap can't lose a coat.
- A closed bag is never repacked by a changed forecast. An untouched open one is. One that was edited or half ticked only shows a note.
- Trips saved before this have one temperature and counts of work days and evenings. They are read as days, and work without a city.
- The most pairs of shoes was a setting per trip. It is now two for everyone, because the user travels with a carry-on. The test that read that setting now looks into the bag.
- A second trip avoids the first one's tops and bottoms only if every outfit still suits its day. The test for it checks that no plain T-shirt goes on a work trip. An earlier wording also forbade the striped one, but the outfit rules allow that under a blazer on any work trip, so it said nothing about second trips.
- What is in the wash can be planned from two days ahead. Tops and bottoms that are away can be planned from three days after that trip ends, coats and shoes from the day after. A guess, to be corrected after real trips.
- Unpacking sends worn tops and bottoms to the wash. Coats and shoes go back to the closet. The Closet shows how much is in the wash, with "All Clean", because otherwise every trip would leave pieces to be turned back one by one.
- Weather is Open-Meteo, as before: city search, the forecast for today and 15 days, and beyond that the same week in the last three years. It could not be reached from the build environment, so only a stand-in was used.
- The first review (3024893 failed) found 17 problems, all now with a test. The main ones:
  - Two trips close together planned on the same clothes, and a piece could be in two closed bags. Planned trips now leave each other's pieces alone when there are enough. A bag names what won't be there, and closing it first offers to unpack the other one.
  - Logging an evening outfit replaced the day's, so a worn shirt counted as clean. A wear now keeps the earlier pieces of that day in `also`, at home too.
  - A second phone that hadn't read the account yet saved its old copy of a trip together with new weather, and so reopened a closed bag. Weather is saved only once the account was read.
  - Changing single days could add a third pair of shoes. A changed day now knows what the bag and the other days hold.
- The second review (8fc3f74 failed on two points) corrected some of these fixes. Two planned trips now leave each other only tops and bottoms alone. A coat and shoes go on both. The outfit planned for a day comes first only while it fits the weather settings. A closed bag for a later trip is opened again when its pieces are needed earlier, never ended.
- A day keeps two outfits, one of them for the evening. Choosing again for the same part of the day corrects that one.
- What is worn when the bag is closed on the day itself comes along.
- When the forecast for a closed bag moves, the bag stays and its days are dressed anew from it.
- Layer and shoes set on a trip are kept with the trip and end with it.
- (Replaced on 2026-12-30 by item 44.) Home is kept to the half degree, on the phone only, to tell home from away. SPEC says no position is stored, and that holds for the account and backups.

## 2026-12-29: Adding many photos
- The user wants a sturdy upload for any number, not one built around 50. The 50 file test stays, as a test.
- A chosen file is saved as it came, before anything is decoded. iPhones stop a web app at any moment, and decoding 50 photos takes minutes. The files wait in the `meta` store, so the phone's database needs no upgrade, and they never leave the phone.
- There is no separate job list. What is left to do is part of the piece, so a piece and its progress can't disagree, and it survives a restore. Only the phone that took the photos does the work. After 2 days any phone may finish it.
- Details and cutouts come first for every piece, studio shots after. Three requests at once, one cutout at a time.
- The color check compares the studio shot with the photo and with the color Gemini read from it, and lists the piece only when it is far from both. The studio shot corrects warm indoor light on purpose, so comparing with the raw photo alone would list many good pale pieces. Patterned pieces get twice the room. Not tried on real photos yet.
- The same file chosen twice is skipped, by its fingerprint. A piece removed from the closet can be added again.
- A photo that was being worked on when the app crashed, twice, is set aside. Otherwise one huge photo could stop Valet at every start. Closing the app is not a crash: `pagehide` and the page being hidden come first.
- What the first review taught (4a0aaff failed): "something went wrong" was treated as "this photo is bad", so a storage hiccup, two reloads or a busy server cost a photo or marked it as failed. Now trouble pauses the work, and a photo goes to the user only when it can't be opened, when the server says no to that photo, or when it fails 3 times while others get through. Its file is kept even then.
- The studio shot was first compared with the brightened cutout, which alone shifted pale colors by up to 0.09. It is compared with the unbrightened one, which differs by 0.003 or less when the color is right (12 drawn garments).
- The second review (a56aed7 failed) found the last ways a photo could block the others or vanish: storage trouble is now recognized where storage is called, not by the kind of error. When several photos fail and nothing gets through, it is the server and nobody's count goes up. One that fails alone goes to the user after 5 tries, and the count survives closing. A phone that was away for more than a day listens to the account before it goes on.
- The third review (2fe84c5) found that a phone woken after days without reloading, a refused upload and a short outage were still handled wrong. Reading the account within 6 hours is what counts as up to date, not a finished sync. A server failure marks a photo only after 5 tries and a full day, because the same answer can come from an outage. The test that expected 5 tries alone now moves the clock by a day, and also covers two stubborn photos.
- The test "A server that stumbles is tried again" became six tests: five kinds of server trouble that must never count as a failed photo, and one photo that always fails.
- A tap that began within 60 ms of the last one could be lost to a redraw, because the timer of the first ended the protection of the second. It showed as a test that failed about once in fifty runs. The test now taps twice on purpose, and fails every time without the fix.
- Saving Edit replaces only what was touched, because the form may be older than what Gemini found meanwhile.
- Accepted: a request that is cut off by closing the app is sent and paid for again, up to 3 at a time. Two phones can each ask for the same profile, at a fifth of a cent.
- The profile (item 26) comes in the same request as the type and color, so it needs the server function deployed. Until then pieces are added without one, and get it later by themselves.
- One photo still opens the form at once, because then the user is there to look. Store lists still go one by one.
- The old test of a bad photo between two good ones, walked through form by form, now checks the same thing in a batch.

## 2026-12-29: How the visual release moves, and what changed in the tests
- Springs are worked out in JavaScript and played as plain keyframes. That gives them the finger's speed and avoids `linear()`, which is slow in Safari before 27.3, so the user's iOS version no longer matters for the design. Not measured on an iPhone.
- Closing a sheet happens at once for the app, and only its picture slides out. Waiting for the animation would have blocked taps and changed what `sheet.open` means in 20 places.
- Pulling a sheet's bar and letting go also counts as a click on the sheet, which closed it. That bug was there before. A click now closes a sheet only when it lands outside it.
- Until the closet is open, Today hides the outfit instead of flashing sample clothes. After 1.5 seconds it shows whatever there is.
- Closed sideways, the tab labels were already hidden. The Add button went from 48 to 44px and the gaps got tighter, so four tabs fit below the clock.
- Tests that opened Settings as a sheet now open the tab. The checks themselves are the same. The backup test waits for "Backup restored", because there is no sheet to wait for. The two counts of tabs went from 3 to 4.

## 2026-12-29: Review of items 26 to 34 with the user
- Trips become the suitcase, ahead of the daily agent, because the user travels for work regularly. Dates switch it on and location only confirms, because a web app can read the location only while it is open.
- The agent stays one call a day. Estimated at 50 pieces with January 2027 prices: about $1.15 a month on gemini-3.8-flash, $0.35 on 3.5-flash-lite, about $6 for a chain of steps, which is not expected to dress anyone better. Estimates, not measured.
- Code sets limits (clean, owned, right for the weather), the agent has taste. The rules don't choose its candidates.
- No calendar, and no suggestions of pieces the user doesn't own, for now. A line of text like "client dinner" gives most of what a calendar would.
- The taste skill (github.com/Leonxlnx/taste-skill, 033b4aa) was read and not installed. It is for websites, asks for eight sections, and adds a check that runs at every stop. The Apple design skill (github.com/dickwu/apple-design-skill) leads, with phone-app-design for the poses.
- Motion before this: one curve everywhere, which covers two thirds of the way in the first fifth of the time, no closing animation, and swipes that ignore the finger's speed. Springs need `linear()`, which Safari ran on the main thread until 27.3 (WebKit bug 312407, Safari 27.3 release notes).

## 2026-12-29: No dev copy for now
- The user asked for one, then dropped it as too much for a pet project. They want it when Valet becomes more than that. Nothing was ever created in Supabase or with a host.
- It was built and tested, then undone. The code is in be9681a and can be brought back from there. What it taught: a dev copy needs its own web address, because two apps on `bitsipper.github.io` share browser storage and one could damage the other's closet, and its own tables, bucket, function and account.
- Until then the user clears releases from pictures and test results, and the first try on a phone is the live app. So keep releases small, and ask for a backup before any release that changes how the phone stores things.

## 2026-12-29: The user clears every release
- The user wants to test first: "it should only merge once I clear it so we test correctly". The standing permission to merge after a passing review is gone. The one for deploying the function and its database went with it, because those also change the live app without a merge.

## 2026-12-29: One plan, in SPEC.md
- ROADMAP.md existed for a few minutes. The user had it merged into SPEC.md so there are no competing files that a new session has to reconcile. Item numbers 1 to 23 kept their meaning, new items follow from 24.
- The user's three requests are quoted in SPEC.md. The details under them (one call a day, rules underneath, no trained model, the 20 morning test) are proposals they saw and had merged.

## 2026-12-29: The round 1 release left the phone with a blank screen
- The user reopened Valet minutes after the release and saw only empty glass. Reproduced: one old file (`brain.js`) beside a new `app.js` stops every script before the closet is opened. `sw.js` fetched file by file through the browser's cache, and GitHub Pages lets files be kept for 10 minutes, so versions could mix. One stalled file on slow Wi-Fi looks the same. Which of the two happened on the phone is not known.
- Now a version is downloaded whole, past every cache, before any of it is used, and the phone runs only from that copy. The cost: an update shows up on the next open after it was downloaded, not at once.
- `index.html` repairs a failed start once by itself, then says the clothes are safe and offers Try Again. It never touches the closet's database.
- Missed before release: every test loaded a clean browser. `tests/update.test.mjs` now covers mixed, half-delivered and offline starts. The user's path (old version, broken release, fix) was replayed with their real backup: 8 of 8 pieces came back.
- The Home Screen icons were pictures of a 404 page since the first version. Redrawn, source in `icons/icon.svg`. iOS keeps the icon from the day it was added, so it changes only when the app is added again.

## 2026-12-29: Email and password, one owner, no emails sent (76c42b8, d68582a)
- The user asked for "real sign in rather than a code based sign up so storage is permanent". A sign-in alone would not have saved anything, because the closet was only in the phone's browser. So it came with a cloud copy.
- Email and password over Google or Apple sign-in: no outside setup, and it stays inside the Home Screen app, where a link from an email would open Safari instead.
- Supabase's public sign-up can't be the way in. The repo and its key are public, so a stranger could sign up and spend on the Gemini key. The server function makes the one account, after checking the access code. A stranger's account can read and write nothing (`tests/rls.test.mjs`).
- The phone that already has the code sends it by itself, so the user never types it there. The code is then forgotten on that phone. It is needed again only for a forgotten password.
- This replaces SPEC.md's rule that photos are reachable only through the server function with an access code. They are now reachable with the owner's sign-in, enforced by the database.

## 2026-12-29: The phone is the master copy, the cloud follows (76c42b8)
- Every change is written with a note in an outbox, in one transaction, and the note goes only when the account has confirmed it. Closing the app at any point loses nothing.
- When two phones change the same piece, the change still waiting on a phone replaces the whole piece. Merging field by field was judged not worth it for one person.

## 2026-12-29: Store pictures come from the store's page, never from the model (0dbe027)
- The user wants the stock picture, not an illustration. Gemini may name the product and its page, but a picture counts only if it was found on a page that was fetched and it downloaded as an image. A wrong product's photo is worse than none.
- Image search in Gemini is documented only for the image model, with display rules, so it isn't used.
- Stores that refuse apps are not worked around. Valet looks for the product in another store, then says so and suggests a screenshot.
- Known gap: the server checks a website's address before fetching, but the fetch looks it up again, so a hostile site could switch it in between. Limited by the sign-in and by requiring https.

## 2026-12-29: Shoes optional (3c12f5c)
- Shoes are used when the closet has a clean pair, unless they are switched off in the Weather sheet or by tapping them. Missing shoes count as an ordinary pair for warmth, so the clothes chosen stay about the same.
- Closets with shoes get exactly the outfits they got before: no difference in 7,633 comparisons with the old code.

## 2026-12-29: What two failed reviews of the redesign taught (503cb84, 5e680a0)
- The first tests ran without an access code, so they never saw the extra Style Me button that squeezed Wear Today. Layout tests now run connected, with a pinned piece and a long reason.
- Letting the buttons wrap fixed the squeeze but made the card taller than a 368px screen. The reason text now has a height limit there and scrolls.
- A sheet's main button is pinned to the bottom of the sheet, and messages appear above it. Before, it needed scrolling on most poses.

## 2026-12-29: Redesign around the outfit (cdcf37b)
- The user opened the hosted app on an iPhone Duo, said it was "not looking too good", and pointed to a design reel. Its on-screen principles: one clear hierarchy, an 8px grid, a small type scale, a full-bleed hero, layered glass, ambient light. Read from the on-screen text only, no audio.
- So: one large overlapping flat lay, one big number (the temperature), controls on glass over it, window light that shifts with the hour.
- The scrolling row per garment was replaced by swiping the garment itself. Rows forced equal, separate boxes, which made the pieces float apart.
- The user's screenshots show the page running full width under the 84px strip on the right that holds the camera, clock and battery. The old CSS ignored the right inset, so the strip covered the temperature and one plan choice. Tabs now sit in the free part of the strip.
- The two-page view is chosen from width and shape, never from a device name or Safari's fold detection.

## 2026-12-29: The function tolerates spaces around the key's name (95ce654)
- The secret was saved from a phone as `GEMINI_API_KEY` plus a space, which the Supabase dashboard doesn't show, so the function reported no key. Matching the trimmed name saves the user from fetching the key again.
- Dead end: redeploying the same code. The logs show the function starts fresh on every call, so it was never an old copy.
- Diagnosed by briefly deploying a version that listed secret names, never values, behind the access code. It has been replaced.

## 2026-12-29: Setup for continuous work
- Work happens on `agent/work`. `main` is what gets hosted, so pushing work in progress there would deploy it.
- The repo is public, so context files hold no access code, keys or personal details.

## 2026-12-29: Gemini runs behind one server function (72016fd)
- The key stays in a Supabase secret, "off the phone", with daily caps to limit spending. Source: comments in `supabase/functions/valet/index.ts`, README.
- A private access code protects the function, stored as a SHA-256 hash. Source: `access_codes` migration, README.
- Daily caps are 150 studio shots and 400 text requests. Source: `CAPS`. Reason for these exact numbers not recorded.
- Prompts live on the server and the function accepts only five named actions. Source: `ACTIONS`. Reason not recorded.
- The app sends the original photo to Gemini, not the cutout. Source: `begin` and `reshoot` in `js/app.js`. Reason not recorded.
- If Google rejects the transparent background setting, the function retries without it and the phone cuts the result out. Source: comment in `studio`.

## 2026-12-29: Rejected, running as a page inside Claude (bf395ce, removed in 72016fd)
- The first version could also store data and call Claude when opened inside Claude. All of it was removed when Gemini was added. Source: diff of `js/brain.js` and `js/store.js`. Reason not recorded in the repo.

## 2026-12-29: Dark fabric is barely brightened (a7d211f)
- Only pale fabric gets a real lift, because "lifting a dark coat would change its color". Source: commit and comment in `js/cutout.js`.

## 2026-12-29: First version (bf395ce)
- The next photo is prepared while the current one is being checked, because Gemini "takes a while". Source: comment above `jobs` in `js/app.js` (added in 72016fd).
- Data stays in the phone's browser storage, with a manual backup file. Source: README. Sync is listed there as not built.
- The paper behind an outfit is the hue opposite its strongest color. Yellow is kept light because it "only looks clean when it is light", and never beige. Source: comments in `js/color.js`.
- Trip packing charges for each new piece and treats packed ones as free, to find the fewest pieces. Source: comment in `js/engine.js`.
- If the model can't load, a simpler background fill does the cutout. Source: comment on `floodMask`.
- No build step, framework or dependencies. Source: README and `package.json`. Reason not recorded.
