# Decisions

Newest first. Each entry says what supports it. "Reason not recorded" means the repo shows the choice but not why.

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
