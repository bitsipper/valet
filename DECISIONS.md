# Decisions

Newest first. Each entry says what supports it. "Reason not recorded" means the repo shows the choice but not why.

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
