// TV browser music: old-style AudioContext (resume()/decodeAudioData
// return undefined, callback decode), autoplay-blocked until a remote
// OK keydown; HTMLAudio fallback when decode fails.
// Run: PORT=3100 npm start, then node tests/tv-music-unlock-test.mjs
import { chromium } from "playwright";
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const BASE = "http://127.0.0.1:3100";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (body) => (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
const browser = await chromium.launch();

const stubChapter = Buffer.from(await (await fetch(`${BASE}/money.mp3`)).arrayBuffer());
async function tvPage(decodeFails) {
  // Block the service worker: its fetch handler would bypass page.route
  // and the stub chapters would never be served.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: "block" });
  const page = await context.newPage();
  // Chapter files are supplied separately; stub them so this unlock test
  // does not depend on public/music/ existing yet.
  await page.route(/\/music\/chapter-\d+\.mp3/, async (route) => {
    await route.fulfill({ contentType: "audio/mpeg", body: stubChapter });
  });
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await page.addInitScript((fails) => {
    window.__decodeFails = fails;
    window.__musicStarts = 0; window.__musicStops = 0; window.__htmlPlays = 0;
    class FakeSource {
      connect() {}
      start() { window.__musicStarts++; }
      stop() { window.__musicStops++; if (this.onended) this.onended(); }
    }
    class FakeGain {
      constructor() { this.gain = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} }; }
      connect() {}
    }
    class FakeOsc {
      constructor() { this.frequency = { setValueAtTime() {} }; }
      connect() {} start() {} stop() {}
    }
    class FakeCtx {
      constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; }
      resume() { this.state = "running"; return undefined; } // old TV browser: no Promise
      createBufferSource() { return new FakeSource(); }
      createGain() { return new FakeGain(); }
      createOscillator() { return new FakeOsc(); }
      decodeAudioData(_data, ok, bad) {
        // Callback-only, returns undefined, like old Chromium/WebKit.
        // Chapter-length buffer: no segue fires during this unlock test
        // (sequencing itself is covered by music-chapters-test.mjs).
        setTimeout(() => { if (window.__decodeFails) bad(new Error("decode")); else ok({ duration: 180 }); }, 10);
        return undefined;
      }
    }
    window.AudioContext = FakeCtx;
    HTMLMediaElement.prototype.play = function () {
      window.__htmlPlays++;
      Object.defineProperty(this, "paused", { value: false, configurable: true });
      this.dispatchEvent(new Event("playing"));
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () {
      Object.defineProperty(this, "paused", { value: true, configurable: true });
      this.dispatchEvent(new Event("pause"));
    };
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
    localStorage.setItem("pp-music", "1");
  }, [code, SCREEN]);
  await page.goto(`${BASE}/?room=${code}`, { waitUntil: "networkidle" });
  await sleep(1600); // prompt appears after its 1.2s grace period
  return page;
}

// A. Callback decode + promise-less resume: remote OK starts music.
const tv = await tvPage(false);
check("music toggle says ON", /Music ON/.test(await tv.evaluate(() => document.body.innerText)));
check("press-OK prompt shown while silent", await tv.evaluate(() => !!document.querySelector('[data-testid="music-prompt"]')));
await tv.screenshot({ path: "/home/hatch/workspace/monoparty-tv-music-prompt.png" });
await tv.keyboard.press("Enter"); // TV remote OK
await sleep(900);
let state = await tv.evaluate(() => ({ starts: window.__musicStarts, html: window.__htmlPlays, prompt: !!document.querySelector('[data-testid="music-prompt"]') }));
check("remote OK unlocks and music starts", state.starts === 1, JSON.stringify(state));
check("prompt hides once playing", !state.prompt, JSON.stringify(state));
await tv.keyboard.press("Enter");
await sleep(400);
state = await tv.evaluate(() => ({ starts: window.__musicStarts }));
check("no double-play on further keys", state.starts === 1, JSON.stringify(state));
// Toggle off stays off, no prompt; toggle on restarts once.
await tv.click('[data-testid="music"]');
await sleep(500);
state = await tv.evaluate(() => ({ stops: window.__musicStops, prompt: !!document.querySelector('[data-testid="music-prompt"]'), text: document.body.innerText.includes("Music OFF") }));
check("toggle off stops music, no prompt", state.stops >= 1 && !state.prompt && state.text, JSON.stringify(state));
await tv.keyboard.press("ArrowDown"); // not Enter: focus is on the toggle button
await sleep(400);
check("keys do not restart while toggled off", (await tv.evaluate(() => window.__musicStarts)) === 1);
await tv.click('[data-testid="music"]');
await sleep(900);
state = await tv.evaluate(() => ({ starts: window.__musicStarts, prompt: !!document.querySelector('[data-testid="music-prompt"]') }));
check("toggle on restarts music once", state.starts === 2 && !state.prompt, JSON.stringify(state));
await tv.close();

// B. Decode fails entirely: HTMLAudio fallback plays instead.
const tv2 = await tvPage(true);
check("prompt shown when decode will fail", await tv2.evaluate(() => !!document.querySelector('[data-testid="music-prompt"]')));
await tv2.keyboard.press("Enter");
await sleep(1200);
state = await tv2.evaluate(() => ({ starts: window.__musicStarts, html: window.__htmlPlays, prompt: !!document.querySelector('[data-testid="music-prompt"]') }));
check("HTMLAudio fallback plays when decode fails", state.html >= 1 && !state.prompt, JSON.stringify(state));
await tv2.close();

// C. Phone home unchanged, no TV prompt.
const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
await phone.goto(BASE, { waitUntil: "networkidle" });
await sleep(1500);
check("phone menu boots, no music prompt", /TV MODE/.test(await phone.evaluate(() => document.body.innerText)) &&
  !(await phone.evaluate(() => !!document.querySelector('[data-testid="music-prompt"]'))));

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
