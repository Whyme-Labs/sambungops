# SambungOps handover — 25 December 2026 (MYT)


## 27 Dec: agent replies were silent (fixed)
Recording the demo showed callers heard only the greeting: every later reply was digital silence. Cause: text tokens carried
`lang` (en-US / ms-MY / zh-CN) but ConversationRelay only declares `<Language code="multi">`, so Twilio found no voice and
played nothing, with no debugger alert. Fix: tokens carry no `lang`; ElevenLabs' default multilingual voice reads en/ms/zh
text as written. The voice e2e checked transcripts and case state only, so it passed throughout. To verify audio, the demo
capture (`video/capture.mjs`) records the remote WebRTC track in the page; check that it is not silent after the greeting.

Same recordings: a closing line (goodbye summary, the unsupported-language refusal) was cut off mid-sentence, because
Twilio stops speech at `{type:'end'}`. `end` is now held for an estimate of the speech before it (65 ms per character,
230 ms per Han character, plus 1.2 s; measured pace is about 55 and 150). ConversationRelay sends no playback-finished event.

## Goal
Build a vendor-owned, phone-first after-sales service recovery operating layer, initially targeting refrigeration failures in Malaysian F&B. The product is not a general chatbot or directory: it obtains a qualified technician's explicit commitment, handles changing parts, warranty and quote approvals, and confirms restoration without claiming unverified outcomes. Expand through configurations (HVAC/property, POS/IT, industrial), not cloned apps. See [build brief](../SAMBUNGOPS_BUILD_BRIEF.md).

## What exists
The source imported here is the isolated Astra 6.2 High prototype at local commit `32f728da0a958aa91f8612d739c8713ab0b8610d`. User allowed that model for SambungOps only. Do not use it for other projects without permission. Use the current session's authorized model.
- `src/engine.mjs`: deterministic revision-bound decisions, asset/warranty qualification, offers/acceptances, quote approvals, human escalation, work evidence and closure.
- `src/store.mjs`, `schema.sql`, `src/project.mjs`: SQLite transaction/event store, scoped capability tokens, separate views, retry/idempotency and optimistic concurrency.
- `src/server.mjs`, `public/`: loopback HTTP API, vendor dashboard/customer and technician views. `src/demo.mjs` provides fixtures. `src/voice.mjs` is a limited synthetic transcript parser, **not live speech or an LLM**.
- `src/worker.mjs`, `wrangler.jsonc`: deployed Cloudflare Worker (static assets + one `Desk` Durable Object with SQLite storage and the ConversationRelay WebSockets). `src/app.mjs` is the shared handler for Node and Workers; `src/ledger.mjs` the runtime-neutral store.
- `dist/SambungOps-demo.html`: offline interactive demo, no credentials needed. Open it and select **Jump to disputed quote**. Inspect Customer view after revised RM240 instead of RM180 approval; technician agreed to inspection only, not repair.
- `docs/VERIFICATION.md`, `docs/vendor-desk.png`, `docs/customer-mobile.png`: browser and test evidence.

## Reproduce
```sh
git clone https://github.com/Whyme-Labs/sambungops.git
cd sambungops
npm test
npm start
# http://127.0.0.1:4178
# optional: npm run bundle; deploy: npm run deploy (wrangler, account Swmengappdev)
```
Node >=22.13, verified 24.24.0; no npm runtime dependencies. 24/24 tests independently rerun by the coordinating agent. Desktop and 390px mobile Chromium 131 exercised both standalone HTML and SQLite app through all 18 synthetic transitions, reload, accurate callback and closure. These are authored scenarios, not held-out human field trials. No real customer data, calls, payments, deployment or observed ROI. Archived original ZIP SHA256 `cb4e283df6ae81dcb67186d8094f3b91ffc55071cf34192321e83d6c87e30e48`.

## Status 25 Dec 2026 (branch `voice-relay`)
- Devpost: registered for the Twilio Voice AI Hackathon as `whymelabs` (Working solo, Malaysia).
- Twilio credit form: **submitted** 25 Dec for account ACae494a…74e0f (upgraded, pay-as-you-go, USD, Track 1). Review starts after 4 Jan. An ID + face check by Didit may follow by email to wmhy.tech@gmail.com. The code is applied via Billing > Add Funds > Promo Code and expires 25 Jan 2027, 5 pm PT. Do not create another Twilio account.
- Built the inbound ConversationRelay adapter (`src/relay.mjs`, `src/ws.mjs`, `/twilio/voice`, `/twilio/relay`) with signature checks and 5 new tests (29/29 pass). Not yet run against a live number.
- Built the outbound technician offer call (`POST /api/call-technician`, `TechnicianCallSession`, single-use CallSid-bound legs). 36/36 tests pass, using a fake Twilio API server. Not run live.
- Next: upgraded Twilio number + tunnel + `TECH_PHONE_*` → first real inbound and outbound calls. Check how Twilio signs the WebSocket handshake, and the order of the outbound webhook vs the Calls API response. Add a desk UI button for "Call technician".

## Synthetic-voice end-to-end test (26 Dec 2026)
`npm run test:voice`: TTS WAVs act as the microphone in headless Chrome, making real Twilio calls through the Worker. Caller correction, hedge refusal, and technician conditional-refusal/accept/part all passed, with transcripts checked via `wrangler tail`. Also fixed: a hedge during a readback now re-asks the same readback instead of asking for the serial from scratch. Malay (superseded by the section above): solved with auto-detect, not a language menu. `twiml()` sets `language="multi"` + `<Language code="multi">` (Deepgram nova-3, ElevenLabs; multi requires both). Tried live: attribute alone made Twilio drop the call after 5 s with no alert. Deepgram tags Malay as `id` and writes "delapan"; NUM has it. It also splits a slowly read serial into two utterances, so `CallSession` holds a digits-only utterance under four digits (`digitsOnly`) and joins it with the next; any other turn drops it. With multi, a synthetic "Part available." was once heard as "Not available." (recorded in the safe direction and read back). Replies are still English.

## 27 Dec 2026
- **Twilio suspension:** the account was suspended because its credits ran out. The owner is topping up (about US$20, auto-recharge off). The hackathon credit request was rejected because the name didn't match Devpost (fixable by resubmitting with the exact Devpost name).
- **Lower spend caps** set as Worker secrets: SAMBUNG_MAX_WEB_CALLS=10 and SAMBUNG_MAX_CALLS=5 per day. Raise them for a recording day.
- **Testing policy:** no full voice e2e runs; targeted `E2E_ONLY=…` only, and ask the owner first.
- **Added:** LICENSE (MIT, "whymelabs"), docs/DEVPOST.md (submission text and judge testing instructions), docs/DEMO-SCRIPT.md (shot list under 3 minutes; the first 15 s is a live call).
- **Repo is public** (27 Dec): https://github.com/Whyme-Labs/sambungops, main = voice-relay, MIT. Still required: a public YouTube video and a working judge line.

## ⚠️ Twilio account deactivated (26 Dec 2026, ~09:00 UTC)
Every Twilio API call now returns 20003 "account … with status 4 is not active", and browser tokens fail with 20101. This affects the judges' line +1 901 657 5139, browser calling, and straits-bot SMS on the same account. Calls worked until about 08:45 UTC, after roughly 60 test calls that day. The owner must check the Twilio console (billing / balance, or a suspension notice). Nothing in the app can fix it. `/call` now shows "The demo line is unavailable right now (20101)" instead of hanging.

## Multilingual + abuse hardening (26 Dec 2026)
- **Languages en/ms/zh.** `src/speech.mjs` holds every spoken line per language (fixed reviewed text plus engine values) and the domain-term translations. Sessions follow Deepgram's per-utterance `lang`. One-word turns don't switch. Unsupported tags can't commit, and two unsupported sentences escalate and end the call. Opening language: browser `navigator.language` (sent as a Voice SDK param), else `DEFAULT_LANG`, technicians from `staffLang` (iman ms, mei en, kai zh). Replies carry Twilio's `lang` tag. Commit events carry `lang` in their data.
- **Vetoes.** Mandarin hedge/negation matched by character (没错/没问题 excepted). Cantonese (zh-HK) is deliberately unsupported (唔/冇).
- **Abuse.**
  - Transcript JSON-quoted into Clef state.
  - Readback "yes" must start with an affirmative and be ≤8 words / ≤12 Han characters: this fixed 2 adversarial false commits.
  - At most 3 unmatched serials per call, then escalate: no register enumeration.
  - 11 adversarial eval cases.
  - Threat table in the README.
- **Eval.** 107 cases: Clef 104/107, 0 false commits; grammar 94/107, 0. The eval now warns if Clef calls failed: an expired wrangler OAuth token had silently turned a "Clef" run into the grammar. Refresh it with `npx wrangler whoami`.
- **Voice e2e.** Adds Mandarin (zh-CN browser, Tingting voice) and Spanish fail-closed scenarios, plus a check for Twilio alerts 64106/64107. It waits out the per-IP limit (3 web calls per 10 min) instead of loosening it.
- **Live findings.**
  - Calls dropping at about 24 s were Twilio alert 32014 (RTP timeout): the synthetic WAV's digital silence. The e2e now mixes in faint noise.
  - Deepgram tags are noisy on short turns, so `langOf(tag,text)` corrects them: Chinese characters mean zh, and 2 or more Malay words under an unsupported tag mean ms.
  - Speech-to-text dropped Mandarin digits read one by one with pauses, so the test says 序列号是八八零七.
  - `/twilio/relay-end` logs each session's end status.
  - The e2e respects the per-IP limit (waits) and the daily web-call cap (fails clearly). Today's testing needed SAMBUNG_MAX_WEB_CALLS=60 temporarily.
  - Once, right after a deploy, the second call got BUSY (in-memory live counter). It wasn't reproducible with debug logging; if it recurs, persist the counter in DO storage.
- **Open.** Native-speaker review of the ms/zh catalogs. Tamil next (Deepgram multi and ElevenLabs both support ta).

## Intent reading: Cloudflare Clef (26 Dec 2026)
The Worker reads caller and technician intent with Clef (Workers AI binding `AI`), with commitment thresholds, a deterministic hedge/negation veto and a grammar fallback (see README). Eval: `node scripts/eval-intents.mjs` (Clef 70/72, 0 false commitments). Verified live: "so is anyone coming or not" answered as a status question through the deployed Worker. The eval also found and fixed two false commitments in the grammar.

## Deployed: 25 Dec 2026
https://sambungops.swmengappdev.workers.dev (landing), `/desk`, `/call`, `/tech`. Smoke-tested live: pages and CSP, case API, unsigned webhook 403, signed webhook → wss TwiML, unsigned WebSocket refused, and a signed simulated ConversationRelay conversation (readback, correction, yes → serial committed, goodbye). The number's voice webhook and the TwiML App now point at the Worker; the temporary tunnel is retired. Verified live on 26 Dec 2026 (02:51–02:55 UTC), through the Worker:
- Browser customer call to case 7e1913781f0f (58 s, completed).
- Desk "Ring Mei Tan in browser": Twilio rang `client:tech-7e1913781f0f-mei` from +1 901 657 5139 (42 s, completed). Mei answered on `/tech`, heard the offer and said "I accept", and the agent replied "Recorded: you accepted inspection 1". This is the owner's report; the timeline was not read back.

Still unverified live: phone legs (`TECH_PHONE_*` plus the desk secret).

## First live call: 25 Dec 2026, verified
A browser call from `/call` (CallSid CAc0ad4b…b652, `client:web-…`, 78 s, completed) went through the real Twilio → signed webhook → signed ConversationRelay WebSocket → engine path. Recorded: fault reported (customer), then 21 s later serial COLD-8807 verified after readback and "yes", and coverage S-07 §4. Both Twilio signature checks (HTTP and WS handshake) passed live. The deterministic interpreter was used (no Anthropic key).

## Browser calling
The owner chose browser calls (`/call`, Twilio Voice JS SDK) over dialling the US number, to avoid international call charges for testers and judges. It still needs an owner-created API key and the TwiML App (`scripts/twiml-app.mjs`). See the README.

## Live number
SambungOps borrows the existing US number +1 901 657 5139 (PNe43ccf6c08ac4703abb8accd3b51fc40). Before the switch, its voice "A call comes in" was Webhook POST `https://straits-bot.swmengappdev.workers.dev/api/webhooks/whatsapp`, with no backup or status callback. Owner decision (25 Dec): keep voice on SambungOps as the judges' backup phone line. Messaging on the number stays with straits-bot, which is a separate webhook. **Before judging:** voice points at a temporary trycloudflare URL that changes on every tunnel restart. Move to a stable URL (a named Cloudflare tunnel or a deployment) and update the number's voice webhook and the TwiML App (`scripts/twiml-app.mjs`).

## Next milestones (in order)
1. Register for [Twilio Voice AI Hackathon](https://twilio.devpost.com/) using the owner's existing Devpost account. Registration was NOT completed here; login was required and owner opted to continue in a different agent session. No credits requested or redeemed. Official [rules](https://twilio.devpost.com/rules) §4 provide a US$25 credit request form linked from the rules; follow the actual link there. An existing active Twilio account in good standing qualifies. Wei Meng authorized using his existing account, but not charging/spending or making calls yet. One code per entrant, first come, processing ~3 business days, holiday fulfillment paused Dec 23–Jan 4. Request deadline Jan 23 2027 04:00 MYT; expires Jan 26 09:00 MYT. No duplicate applications. Use console Billing > Add Funds > Promo Code for upgraded accounts. Do not expose account credentials or create duplicate accounts.
2. Prioritize a working judge-callable non-trial line or hosted outbound trigger before widening the UI. Confirm regional numbering/caller-ID eligibility and trial limits ([Twilio trial](https://www.twilio.com/docs/usage/trials/try-out-voice), [Malaysia voice](https://www.twilio.com/en-us/guidelines/my/voice)). Trial cannot use ConversationRelay/Media Streams and restricts destinations. Estimate cost with current official pricing; ask owner before paid calls or number purchase. Keep production consent/privacy and human escalation in scope. No emergency call use. Implement Twilio ConversationRelay or Agent Connect with model-provider interface, signature verification, ordered events, interruption handling, delivery outbox, reconciliation, and real auth. Use a deterministic command boundary, not free-form state mutation.
3. Demonstrate multi-party independently accepted service negotiation in real calls. Exact asset/quote revision validation; technician declines, qualified replacement accepts inspection, revised part/price needs fresh approval, callback honestly distinguishes confirmed vs pending, closure awaits evidence and customer confirmation. Need real phone test, interruption/no-answer/retry/withdrawal, privacy/tenant isolation and no accidental callbacks. Measure latency and false commitments before claiming implementation.
4. Run independent 12 held-out scenarios + 8 fault injections. Any stale commitment, unauthorized charge, duplicate dispatch or privacy leak is a release blocker. Seek consented anonymized historical cases to measure median/P90 elapsed time to qualified commitment, human handling, reopened cases and cost versus phone/WhatsApp dispatcher. No invented ROI.

## Competition & differentiation
Track 1 (Voice AI Agent), $7,500 first/$3,000 second, six $1,500 honorable mentions across tracks. Submission deadline Jan 26 2027 09:00 MYT; judging through Feb 16 PST. Requires public open-source licensed repo (owner must approve public release and license), working judge-accessible phone/trigger, English description and public YouTube demo <3 min with live call first 10–15 sec. No submission made here. Official rules above. Credit expires before judging; plan bounded funding for judge access.

[ServiceTitan already auto-dispatches after hours](https://help.servicetitan.com/release-hub/docs/automate-after-hours-dispatching-for-voice-agent-jobs-with-dispatch-pro), but [its FAQ](https://help.servicetitan.com/roofing/docs/ai-voice-agent-for-basic-phones-and-phones-pro-faq) says technician outbound calls are informational rather than changing/cancelling assignments. Differentiate by **two-way coordination across independent parties and revision-bound commitment**, not generic voice AI. [Twilio Coca-Cola dispatch reference](https://customers.twilio.com/en-us/coca-cola) confirms real operational need. Use vendor's own existing service network rather than a new repair marketplace.

## Suggested Skills
- Codebase design/domain modeling and TDD; code review before shipping.
- Cloudflare Workers / D1 / Durable Objects; Twilio official ConversationRelay documentation and signature verification.
- Product design audit for operator and mobile role UX; browser QA; git safety guardrails.
- Use approved existing infrastructure; no GCP, no real customer records until authorized.

**First next action:** clone, run `npm test`, inspect `README.md` and the demo, then register/request credit from official rules. Preserve the tested engine as baseline; build and test the live voice adapter in a new branch. Track implementation issues and PRs here; do not modify unrelated repositories.
