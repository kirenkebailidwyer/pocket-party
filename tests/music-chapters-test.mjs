// Chapter music player (Kiren 2026-12-30): chapter-01..15 in sequence,
// next preloaded, crossfade segue, wraps 15 -> 01, lower background
// gain, missing chapters skipped, HTMLAudio fallback sequences too,
// toggle stops/resumes. Chapter files are supplied separately, so this
// test stubs every chapter with a short real mp3 (money.mp3, 1.26s).
// Run: npm run build, PORT=3100 npm start, then node tests/music-chapters-test.mjs
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "http://127.0.0.1:3100";
const api = async (body) => (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
const stub = Buffer.from(await (await fetch(`${BASE}/money.mp3`)).arrayBuffer());
const feedbackSrc = readFileSync(new URL("../src/feedback.ts", import.meta.url), "utf8");
check("no cafe-jazz reference left", !feedbackSrc.includes("cafe-jazz"));
check("chapter interface 01..15 + lower gain in code",
  feedbackSrc.includes("CHAPTER_COUNT = 15") && feedbackSrc.includes("/music/chapter-") &&
  /MUSIC_GAIN = 0\.0696/.test(feedbackSrc));

const browser = await chromium.launch();
async function tvPage({ decodeFails = false, missing = [] } = {}) {
  // Block the service worker: its fetch handler would bypass page.route
  // and the stub chapters would never be served.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: "block" });
  const page = await context.newPage();
  const chapters = [];
  await page.route(/\/music\/chapter-\d+\.mp3/, async (route) => {
    const m = route.request().url().match(/chapter-(\d+)\.mp3/);
    const n = m ? Number(m[1]) : 0;
    chapters.push(n);
    if (missing.includes(n)) await route.fulfill({ status: 404, body: "no" });
    else await route.fulfill({ contentType: "audio/mpeg", body: stub });
  });
  await page.addInitScript((fails) => {
    localStorage.setItem("pp-music", "1");
    window.__gains = [];
    window.__gainTargets = [];
    const origGain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      const node = origGain.call(this);
      window.__gains.push(node);
      const origRamp = node.gain.linearRampToValueAtTime.bind(node.gain);
      node.gain.linearRampToValueAtTime = (value, when) => {
        window.__gainTargets.push(value);
        return origRamp(value, when);
      };
      return node;
    };
    if (fails) {
      AudioContext.prototype.decodeAudioData = function (_data, _ok, bad) {
        setTimeout(() => bad(new Error("decode")), 5);
        return undefined;
      };
    }
  }, decodeFails);
  const SCREEN = crypto.randomUUID(), P1 = crypto.randomUUID(), P2 = crypto.randomUUID();
  const created = await api({ action: "create", playerId: SCREEN, tv: true });
  const code = created.room.code;
  await api({ action: "join", code, name: "Kiren", playerId: P1 });
  await api({ action: "join", code, name: "Sofia", playerId: P2 });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(([c, i]) => {
    sessionStorage.setItem("pp-player", i);
    sessionStorage.setItem(`pp-room-${c}`, "TV");
    sessionStorage.setItem(`pp-tv-${c}`, "1");
  }, [code, SCREEN]);
  await page.goto(`${BASE}/?room=${code}`, { waitUntil: "networkidle" });
  await sleep(1400); // prompt grace period
  return { page, chapters };
}
const distinct = (list) => list.filter((n, i) => i === 0 || n !== list[i - 1]);
async function waitForChapters(chapters, count, timeoutMs) {
  const started = Date.now();
  while (distinct(chapters).length < count && Date.now() - started < timeoutMs) await sleep(250);
  return distinct(chapters);
}

// A. WebAudio sequence 01..15 then wraps to 01, next preloaded ahead.
{
  const { page, chapters } = await tvPage();
  check("prompt shown before unlock", await page.evaluate(() => !!document.querySelector('[data-testid="music-prompt"]')));
  await page.keyboard.press("Enter");
  const seq = await waitForChapters(chapters, 17, 30000);
  check("chapters requested in order 01..15, wrap to 01, preload 02",
    JSON.stringify(seq.slice(0, 17)) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 1, 2]),
    JSON.stringify(seq));
  check("prompt hidden while playing", !(await page.evaluate(() => !!document.querySelector('[data-testid="music-prompt"]'))));
  const gains = await page.evaluate(() => ({
    values: window.__gains.map((g) => g.gain.value),
    targets: window.__gainTargets,
  }));
  check("background gain stays low (crossfade target 0.0696, nothing above 0.07)",
    gains.targets.some((v) => Math.abs(v - 0.0696) < 0.001) &&
    Math.max(...gains.targets, ...gains.values) <= 0.07,
    JSON.stringify(gains));
  // Toggle off: sequence halts. Toggle on: resumes (prompt stays away).
  await page.click('[data-testid="music"]');
  await sleep(600);
  const haltedAt = distinct(chapters).length;
  await sleep(2200);
  check("toggle off halts chapter sequence", distinct(chapters).length === haltedAt,
    `${haltedAt} -> ${distinct(chapters).length}`);
  check("toggle off label, no prompt", await page.evaluate(() =>
    document.body.innerText.includes("Music OFF") && !document.querySelector('[data-testid="music-prompt"]')));
  await page.click('[data-testid="music"]');
  await sleep(1800);
  check("toggle on resumes playing", await page.evaluate(() =>
    document.body.innerText.includes("Music ON") && !document.querySelector('[data-testid="music-prompt"]')));
  await page.close();
}

// B. Missing chapter-01 is skipped, sequence starts at 02.
{
  const { page, chapters } = await tvPage({ missing: [1] });
  await page.keyboard.press("Enter");
  const seq = await waitForChapters(chapters, 4, 15000);
  check("missing chapter skipped (01 404 -> 02, 03, 04)",
    JSON.stringify(seq.slice(0, 4)) === JSON.stringify([1, 2, 3, 4]) &&
    !(await page.evaluate(() => !!document.querySelector('[data-testid="music-prompt"]'))),
    JSON.stringify(seq));
  await page.close();
}

// C. HTMLAudio fallback (decode fails) sequences chapters too.
{
  const { page, chapters } = await tvPage({ decodeFails: true });
  await page.keyboard.press("Enter");
  const seq = await waitForChapters(chapters, 5, 20000);
  check("HTMLAudio fallback plays 01, preloads 02, segues in order",
    JSON.stringify(seq.slice(0, 5)) === JSON.stringify([1, 2, 3, 4, 5]),
    JSON.stringify(seq));
  check("fallback prompt hidden while playing",
    !(await page.evaluate(() => !!document.querySelector('[data-testid="music-prompt"]'))));
  await page.close();
}

await browser.close();
console.log(`\nmusic-chapters: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
