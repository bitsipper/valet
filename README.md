# Valet

A personal closet. Photograph your clothes, get outfits for the weather and the day, and pack the smallest bag that covers a trip.

The app is static files with no build step. One small server function talks to Gemini and reads store pages. Supabase keeps the account and the cloud copy.

## Put it on your phone

1. In this repo on GitHub, open **Settings, Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, then **main** and **/ (root)**, and save.
3. After a minute, open `https://bitsipper.github.io/valet/` in Safari, tap Share, then **Add to Home Screen**.

## What it does

- **Photo cleanup on the phone.** A small model (U2-Net) finds the garment, then the app evens the light, trims and centers it. This part never uploads a photo. The first cutout downloads about 20 MB, once.
- **Studio shots, optional.** Gemini redraws a hanging or folded piece as a clean product photo, and reads its details. Photos go to Google only when this is turned on.
- **A pick for every morning, optional.** Before you are up, Gemini looks at your clothes, the forecast, what you wore lately and how you like to dress, and picks outfits for work, casual and evening. The rules check every one.
- **Store photos.** Paste a product link, or type a brand and style number, and the piece arrives with the store's own picture. A link to a listing page shows everything on it, to tick what you own.
- **Outfits.** Rules score every combination on warmth, dressiness, color, pattern and what you wore recently. Swipe any piece to change it. Shoes are optional.
- **Tomorrow.** Tap the date to choose the evening before. What you chose comes first the next day.
- **A notification in the morning, optional.** At an hour you set, the weather and your outfit are on the lock screen.
- **Closet.** Grouped by type. Search it, or narrow it by category, brand, color and warmth, alone or together.
- **Laundry by itself.** Pieces go to the wash after a number of wears that fits their type, and one tap brings them back.
- **Trips.** Finds the fewest pieces that cover every work day, casual day and evening, for the weather there. While you are away, outfits come from the suitcase.
- **Works offline** after the first visit.

## Where your data lives

Everything is on the phone first, so the app works offline. After signing in under **Settings**, every piece, photo, worn outfit and trip is also saved to the owner's account and comes back on any phone that signs in. Without an account the closet is only on the phone, and deleting the app deletes it. No photos are stored in this repo.

There is one owner. Making the account takes the access code once, which a phone that already had Gemini on supplies by itself. The code is also how a forgotten password is replaced.

## Turning on Gemini

1. Create a key in Google AI Studio with billing on.
2. In Supabase, project **valet**, add it as an Edge Function secret named `GEMINI_API_KEY`.
3. In the app: **Settings**, sign in.

The morning notification needs a second secret, `VALET_PUSH_KEY`, made by `supabase/push-key.mjs`. Then turn it on in the app under **Settings, Morning Notification**.

The function answers the owner's account, or a phone with the access code (stored as a hash in `access_codes`). It stops at 150 studio shots, 400 text requests, 600 store pictures and 3 morning picks a day.

## Files

| File | Job |
| --- | --- |
| `js/app.js` | Screens and interaction |
| `js/engine.js` | Outfit scoring and trip packing |
| `js/cutout.js`, `js/cutout.worker.js` | Photo cleanup |
| `js/art.js` | Drawn garments, used for samples and pieces without photos |
| `js/filter.js` | Search, filters and groups in the closet |
| `js/pick.js` | The morning pick, as the phone and the server see it |
| `js/suitcase.js`, `js/weather.js` | Trips, and forecasts |
| `js/laundry.js` | What is in the wash |
| `js/days.js`, `js/habits.js` | What happened each day, and what it says about your habits |
| `js/bell.js` | The morning notification on the phone |
| `js/store.js` | Saving on the phone |
| `js/account.js`, `js/sync.js` | Sign-in, and the copy in the account |
| `js/brain.js` | Calls to the server function |
| `supabase/functions/valet/` | The server function: Gemini, the morning pick, the notification, store pages, the account, daily caps |
| `supabase/migrations/` | Tables, the photo bucket and who may read them |

Run it locally with `python3 -m http.server`. The full list of files, and how to test and release, is in [CLAUDE.md](CLAUDE.md).

## Not built yet

- Dresses and accessories
- What comes next is in [SPEC.md](SPEC.md)

## Credits

U2-Net small model by Xuebin Qin and others, ONNX file from [rembg](https://github.com/danielgatis/rembg) (Apache 2.0). [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT). [Phosphor Icons](https://phosphoricons.com) (MIT). [Mona Sans](https://github.com/github/mona-sans) (OFL 1.1). Weather from [Open-Meteo](https://open-meteo.com). Interface built with guidance from [apple-design-skill](https://github.com/dickwu/apple-design-skill).
