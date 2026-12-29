# Valet

A personal closet. Photograph your clothes, get outfits for the weather and the day, and pack the smallest bag that covers a trip.

The app is static files with no build step. One small server function talks to Gemini.

## Put it on your phone

1. In this repo on GitHub, open **Settings, Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, then **main** and **/ (root)**, and save.
3. After a minute, open `https://bitsipper.github.io/valet/` in Safari, tap Share, then **Add to Home Screen**.

## What it does

- **Photo cleanup on the phone.** A small model (U2-Net) finds the garment, then the app evens the light, trims and centers it. This part never uploads a photo. The first cutout downloads about 20 MB, once.
- **Studio shots, optional.** Gemini redraws a hanging or folded piece as a clean product photo, reads its details, and styles outfits on request. Photos go to Google only when this is turned on.
- **Outfits.** Rules score every combination on warmth, dressiness, color, pattern and what you wore recently. Swipe any piece to change it.
- **Trips.** Finds the fewest pieces that cover every work day, casual day and evening.
- **Works offline** after the first visit.

## Where your data lives

On this site, clothes and photos stay in the phone's browser storage. Use **Closet, Settings, Save a Backup** now and then, because deleting the app deletes the closet. No photos are stored in this repo.

## Turning on Gemini

1. Create a key in Google AI Studio with billing on.
2. In Supabase, project **valet**, add it as an Edge Function secret named `GEMINI_API_KEY`.
3. In the app: **Closet, Settings**, enter the access code, **Connect**.

The function only answers requests with a valid access code (stored as a hash in `access_codes`) and stops at 150 studio shots and 400 text requests a day.

## Files

| File | Job |
| --- | --- |
| `js/app.js` | Screens and interaction |
| `js/engine.js` | Outfit scoring and trip packing |
| `js/cutout.js`, `js/cutout.worker.js` | Photo cleanup |
| `js/art.js` | Drawn garments, used for samples and pieces without photos |
| `js/store.js` | Saving on the phone |
| `js/brain.js` | Calls to the server function |
| `supabase/functions/valet/index.ts` | The server function: Gemini, access code, daily caps |

Run it locally with `python3 -m http.server`.

## Not built yet

- Sync between devices
- Dresses and accessories

## Credits

U2-Net small model by Xuebin Qin and others, ONNX file from [rembg](https://github.com/danielgatis/rembg) (Apache 2.0). [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT). [Phosphor Icons](https://phosphoricons.com) (MIT). [Mona Sans](https://github.com/github/mona-sans) (OFL 1.1). Weather from [Open-Meteo](https://open-meteo.com). Interface built with guidance from [apple-design-skill](https://github.com/dickwu/apple-design-skill).
