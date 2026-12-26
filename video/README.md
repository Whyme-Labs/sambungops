# Demo video

Everything in the video is generated here: the calls are real (live Twilio calls to the deployed Worker), and so are the screens. Nothing is mocked.

1. `node capture.mjs [core,tech,ms,zh,es,quote]`: places real calls with synthetic `say` voices as the browser microphone. It records each page (2x), the agent's and caller's audio inside the page, and a timeline (`public/capture/timeline.json`). Needs `playwright-core` in the repo root (`npm i --no-save playwright-core`) and system Chrome. Costs about US$0.07 per call-minute. The daily web-call cap (`SAMBUNG_MAX_WEB_CALLS`) may need raising for a full take; put it back afterwards.
2. `python3 prep.py`: converts the media to MP4/WAV and writes `public/capture/edit.json` (speech turns, offsets).
3. `python3 music.py`: synthesises the soundtrack and SFX (numpy/scipy, no samples).
4. `npm run render`: renders `out/SambungOps-demo.mp4` with Remotion (`src/Demo.tsx` holds the cut: clip times, captions, annotations). The music is silent whenever a call is on screen.

Capture output, music and renders are gitignored. Fonts in `public/fonts` are the site's own (OFL).
