# Roadmap

What the user wants after the current spec. Added 2026-12-29. Nothing here is approved to build yet: SPEC.md still lists "smarter styling" as out of scope, and only the user can change that.

Lines marked **User** are their words. Everything else is a proposal to confirm with them.

## Suggested order

1. R2a, recording what happens to each suggestion. Small, invisible, and it can't be recovered later for days that have passed.
2. The rest of SPEC.md that fills the closet (items 5 to 11). With 2 tops, 4 bottoms, 1 layer and 1 pair of shoes there are 8 outfits for any given weather, so no stylist, rules or agent, has much to choose from.
3. R1, then R2b on top of it.
4. R3 at any time. It touches `css/app.css` and `js/app.js`, so not in parallel with other screen work.

## R1. Smart recommendation

**User:** "rather than doing rule based, having a lightweight agent understanding my clothes and making recommendation based on context"

Today: `js/engine.js` scores every combination with fixed rules. Style Me already asks Gemini for three outfits, but only on request, and it sees names, colors and numbers, not the clothes.

Proposal:
- Understand each piece once. When a piece is added, Gemini looks at its photo and writes a short profile (fit, fabric, weight, texture, what it suits, what to avoid). Stored with the piece, so it syncs and is never paid for twice.
- One call a day, not a chain of steps. In: the profiles, forecast, plan, recent wears and what was learned (R2). Out: a ranked few with a reason each. Kept for the day, so opening Today stays instant.
- Keep the rules underneath, for three jobs: the answer when offline or signed out, a safety check on the agent (no shorts at 30°, only clean pieces that exist), and the baseline it has to beat.

Done when: Today opens with the agent's pick already there, works offline on the rules, and over 20 mornings the user wears the agent's first pick more often than the rules' first pick.

Wrong approach if: it doesn't beat the rules on that count, or mornings feel slower.

To decide with the user: which context counts (calendar was ruled out in SPEC.md, is it in now?), and whether the agent may suggest pieces that are missing from the closet.

## R2. Recommendation learning loop

**User:** "Recommendation learning loop"

Today: a wear stores only the pieces and the time (`wear()` in `js/app.js`). What was suggested, swapped, shuffled past, the weather and the plan are all lost.

R2a, record it. One record per day: what was suggested and by whom (rules or agent), swaps with from and to, shuffles, what was worn, temperature, plan. Goes through `store` like everything else, so it syncs. This needs a new record kind, which means a small database migration (`records.kind` allows four today).

R2b, use it. One person makes about 30 choices a month, far too few to train a model. So: a short written summary of habits ("swaps loafers for sneakers on casual days") refreshed weekly by Gemini and given to the daily call, plus small nudges to the rules for offline use. The user can read it, correct it and clear it.

Done when: a habit shown for two weeks changes the suggestions, the user can see why, and clearing it puts them back.

Watch for: learning from a day that wasn't a choice (laundry, a trip), and narrowing to the same few outfits. Keep one of the picks a deliberate stretch.

## R3. Visual polish

**User:** "Visual enhancement on buttons, animation, etc. to make it more appealing"

Use the phone-app-design skill, and start from pictures of the real phone. Proposal, most visible first:
- Buttons that press like objects: a light edge, a small sink, a quick spring back.
- Outfits that arrive one piece at a time and settle with weight, and a clear moment when one is logged.
- A piece that grows from the grid into its sheet, instead of a sheet sliding over it.
- Sheets, filters and tabs that move with one shared rhythm.

Keep: black, white and glass with color from the clothes, motion that answers a touch, reduced motion, and smooth on the phone. Every change is checked in all iPhone Duo poses.

To decide with the user: a reference app or reel they like the feel of. "More appealing" can't be reviewed without one.
