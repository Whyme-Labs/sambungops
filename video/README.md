# Demo video

Everything in the video is generated here: the calls are real (live Twilio calls to the deployed Worker), and so are the screens. Nothing is mocked.

1. `node capture.mjs [nego,ms,zh,es,…]`: places real calls and records each page (2x), the agent's and caller's audio inside the page, and a timeline (`public/capture/timeline.json`). Needs `playwright-core` in the repo root (`npm i --no-save playwright-core`) and Google Chrome.
   - `nego` (the main story) uses neural voices: Deepgram Aura-2 on Workers AI, generated with your wrangler login and cached as `public/capture/voice-*.wav` (customer thalia, Mei andromeda, Iman arcas). Each page's microphone is a WebAudio stream that speaks a line on cue. The next line waits until the agent's real audio has spoken and gone quiet, or until the case reaches a state. It needs the Worker secret `SAMBUNG_AUTO_DISPATCH=browser`, and usually a raised `SAMBUNG_MAX_WEB_CALLS`, for the capture only. Remove the first and restore the second afterwards. One take is about 4 minutes of calls (about US$0.45).
   - The older scenes (ms, zh, es) use macOS `say` voices played from a WAV, because no Malay or Mandarin neural voice is available here.
   - All pages are closed together at the end. A page left waiting keeps recording, and the 2x desk encoder falls behind real time.
2. `python3 prep.py`: converts the media to MP4/WAV and writes `public/capture/edit.json` (speech turns, offsets).
3. `python3 music.py`: synthesises the soundtrack and SFX (numpy/scipy, no samples).
4. `npm run render`: renders `out/SambungOps-demo.mp4` with Remotion (`src/Demo.tsx` holds the cut: clip times, captions, annotations). The music is silent whenever a call is on screen.

YouTube thumbnail: extract `thumb-desk.png` and `thumb-mei.png` frames into `public/capture/`, then run `npx remotion still src/index.ts Thumb out/thumbnail.jpg --image-format=jpeg` (`src/Thumb.tsx`).

Capture output, music and renders are gitignored. Fonts in `public/fonts` are the site's own (OFL).
