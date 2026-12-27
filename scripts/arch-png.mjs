// Renders docs/architecture.html to docs/architecture.png (needs playwright-core and Google Chrome).
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
await p.goto(new URL('../docs/architecture.html', import.meta.url).href);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: new URL('../docs/architecture.png', import.meta.url).pathname });
await b.close();
