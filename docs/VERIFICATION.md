# Prototype verification
24 of 24 automated tests passed on Node 24.24.0. See test/ for assertions instead of relying on this summary. The domain suite includes 12 authored synthetic cases (three per configuration), and negative tests on scope, quote, part, serial, evidence, actor and retry handling. These are not blind human evaluations or evidence of production incident recovery.

Headless Chromium 131 exercised both the local SQLite server and the standalone HTML. Each replayed the 18-step scenario through real browser clicks, inspected the RM240 approval exception after the callback, checked the 390 CSS-pixel customer view without horizontal overflow, reloaded the page, completed the final customer confirmation and checked the closed state. Each created a fresh case and independently tested the one-click jump to the disputed quote. No page errors; the file-based session made no HTTP requests. Desktop and mobile captures are included in this directory.

To reproduce, run the local server (npm start), install Python Playwright separately, then run:
```sh
CHROMIUM=/path/to/chromium python3 test/browser-smoke.py http://127.0.0.1:4178
```

The Workers adapter was tested with a D1-shaped interface over SQLite, **not** a deployed Worker/D1. No Twilio account or phone call, external API, private customer data, human trial, payment or live repair was involved.
