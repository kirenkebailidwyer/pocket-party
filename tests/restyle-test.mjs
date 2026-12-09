// Restyle test (dev only): the six restyled Party Chest games, via the Lab screen.
// Checks the new look renders, the interactions work, the Number Prompt scoring
// change works (correct-count-first, time tiebreak), and no console errors.
// Run with the local server up: npm start (port 3000).
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
let passed = 0;
let failed = 0;
const errors = [];
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });

async function openGame(id) {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();
  await page.locator(`[data-testid="test-${id}"]`).click();
  await page.locator('[data-testid="solo-ready"]').click();
  await sleep(300);
}
async function resultText() {
  await page.locator('[data-testid="test-result"]').waitFor({ timeout: 60000 });
  return (await page.locator('[data-testid="test-result"] .big-score').textContent()) ?? "";
}

// ---------- 1. Turn Off the Alarm ----------
await openGame("draw");
check("alarm renders with LED clock + brass button", await page.locator('[data-testid="alarm-clock"]').isVisible() && await page.locator('[data-testid="draw-pad"]').isVisible());
check("alarm matches the mock-up (brass bezel, hazard strips, try dots)", (await page.locator(".alarm-bezel").count()) === 1 && (await page.locator(".alarm-hazard").count()) === 2 && (await page.locator(".alarm-dot").count()) === 3);
const ledText = (await page.locator('[data-testid="alarm-clock"]').textContent()) ?? "";
check("alarm LED shows the average reaction", ledText.includes("AVG REACTION"), ledText);
await page.screenshot({ path: `${OUT}/restyle-alarm-wait.png` });
// Early foul: tap during wait.
await page.locator('[data-testid="draw-pad"]').click();
await sleep(150);
check("early tap is a foul (Early, data-state early)", (await page.locator('[data-testid="alarm-status"]').textContent())?.includes("Early") && (await page.locator('[data-testid="draw-pad"]').getAttribute("data-state")) === "early");
// Wait for a go state, then hit it.
let hit = false;
for (let i = 0; i < 40; i++) {
  const state = await page.locator('[data-testid="draw-pad"]').getAttribute("data-state");
  if (state === "go") {
    await page.locator('[data-testid="draw-pad"]').click();
    hit = true;
    break;
  }
  await sleep(150);
}
check("go state appears and a tap registers a hit", hit);
await page.screenshot({ path: `${OUT}/restyle-alarm-hit.png` });
const alarmResult = await resultText();
check("alarm finishes with an average time", /^\d+\.\d{3}s$/.test(alarmResult.trim()), alarmResult);

// ---------- 2. Rent Count ----------
await openGame("numbers");
check("rent count renders marble receipts", await page.locator('[data-testid="rent-desk"]').isVisible() && (await page.locator('[data-testid="dash-prompt"]').count()) === 1);
const sumText = (await page.locator('[data-testid="dash-prompt"]').textContent()) ?? "";
// Pick an answer: find which choice is correct from data-correct, pick it.
const correctBtn = page.locator('[data-testid="dash-choice"][data-correct="1"]');
await correctBtn.first().click();
await sleep(120);
check("correct pick flashes a tick", (await page.locator('[data-testid="dash-mark"]').textContent()) === "✓");
await sleep(300);
const rightPill = (await page.locator('[data-testid="rent-right"]').textContent()) ?? "";
check("HUD pill counts the right answer", rightPill.includes("1"), rightPill);
check("rent count matches the mock-up (receipt label, working slate, gold answers)", ((await page.locator(".r-label").textContent()) ?? "").includes("RECEIPT") && ((await page.locator(".working small").textContent()) ?? "").includes("WORKING") && (await page.locator(".answers .goldbtn").count()) === 4 && (await page.locator(".timerbar").count()) === 1);
await page.screenshot({ path: `${OUT}/restyle-rent.png` });
// Wrong pick flashes a cross.
const wrongBtn = page.locator('[data-testid="dash-choice"][data-correct="0"]');
await wrongBtn.first().click();
await sleep(120);
check("wrong pick flashes a cross", (await page.locator('[data-testid="dash-mark"]').textContent()) === "✗");
const rentResult = await resultText();
check("rent count finishes with a number score", /^-?\d+$/.test(rentResult.trim()), rentResult);

// ---------- 3. Number Prompt ----------
await openGame("prompt");
check("number prompt renders vault plaque + keypad after show", await page.locator('[data-testid="number-prompt"]').isVisible());
check("plaque carries the vault brand", ((await page.locator(".p-brand").textContent()) ?? "").includes("PARK CITY VAULT"));
// Round 1: read the code fast (show is 1500ms), then watch the jumble.
let code = "";
for (let i = 0; i < 12; i++) {
  const el = page.locator('[data-testid="vault-code"]');
  if (await el.count()) { code = ((await el.textContent()) ?? "").trim(); if (/^\d{4}$/.test(code)) break; }
  await sleep(100);
}
check("round 1 code shown on the plaque", /^\d{4}$/.test(code), code);
// Jumble phase: sample the plate, it must never show the real code.
let jumbleSeen = false;
let jumbleLeaked = false;
for (let i = 0; i < 14; i++) {
  const el = page.locator('[data-testid="code-distract"]');
  if (await el.count()) {
    jumbleSeen = true;
    const txt = ((await el.textContent()) ?? "").trim();
    if (txt === code) jumbleLeaked = true;
  }
  await sleep(90);
}
check("jumble phase runs and never shows the real code", jumbleSeen && !jumbleLeaked, `code=${code}`);
// Wait for the keypad, then type a WRONG code for round 1 (change first digit).
await page.locator('[data-testid="key-1"]').waitFor({ timeout: 5000 });
await page.screenshot({ path: `${OUT}/restyle-prompt-keypad.png` });
const wrongCode = `${code[0] === "9" ? "8" : "9"}${code.slice(1)}`;
await page.locator(`[data-testid="key-${wrongCode[0]}"]`).click();
const display = (await page.locator(".key-display").textContent()) ?? "";
check("keypad display shows the typed digit", display.includes(wrongCode[0]), display);
for (const digit of wrongCode.slice(1)) await page.locator(`[data-testid="key-${digit}"]`).click();
await sleep(400);
// Rounds 2 and 3: read code, wait for keypad, type it right.
for (let round = 2; round <= 3; round++) {
  let codeR = "";
  for (let i = 0; i < 12; i++) {
    const el = page.locator('[data-testid="vault-code"]');
    if (await el.count()) { codeR = ((await el.textContent()) ?? "").trim(); if (/^\d{4}$/.test(codeR)) break; }
    await sleep(80);
  }
  check(`round ${round} code shown`, /^\d{4}$/.test(codeR), codeR);
  await page.locator('[data-testid="key-1"]').waitFor({ timeout: 5000 });
  for (const digit of codeR) await page.locator(`[data-testid="key-${digit}"]`).click();
  await sleep(400);
}
const promptResult = await resultText();
check("prompt scores correct-count-first (2/3 after one wrong round)", promptResult.trim().startsWith("2/3"), promptResult);

// ---------- 4. Code Buster ----------
// Open it directly (not via openGame) so the in-page light recorder can be
// installed the moment the game mounts — playback starts 400ms later, and
// polling the DOM from Node is too slow to catch every 420ms light.
await page.goto(BASE, { waitUntil: "networkidle" });
await page.locator('[data-testid="test-games"]').click();
await page.locator('[data-testid="test-pattern"]').click();
await page.locator('[data-testid="solo-ready"]').click();
await page.locator('[data-testid="pattern-tap"]').waitFor({ timeout: 5000 });
check("code buster renders the dial", await page.locator('[data-testid="pattern-tap"]').isVisible() && (await page.locator('[data-testid="vault-light"]').count()) === 10);
check("code buster matches the mock-up (SVG dial, step pips, HUD pills)", (await page.locator(".code-dial svg").count()) === 1 && (await page.locator(".step-pip").count()) === 3 && (await page.locator('[data-testid="pattern-status"]').count()) === 1);
await page.evaluate(() => {
  window.__litSeq = [];
  window.__litLast = -1;
  const obs = new MutationObserver((mutations) => {
    for (const m of mutations) {
      const el = m.target;
      if (!el.classList) continue;
      if (el.classList.contains("is-on")) {
        const lights = [...document.querySelectorAll('[data-testid="vault-light"]')];
        const idx = lights.indexOf(el);
        if (idx !== -1 && idx !== window.__litLast) {
          window.__litSeq.push(idx);
          window.__litLast = idx;
        }
      } else {
        // Light went off: the same light may come on again next, and it
        // must be recorded as a separate step in the pattern.
        window.__litLast = -1;
      }
    }
  });
  const ring = document.querySelector('[data-testid="pattern-tap"]');
  if (ring) obs.observe(ring, { attributes: true, subtree: true, attributeFilter: ["class"] });
  window.__litObs = obs;
});
await sleep(900);
await page.screenshot({ path: `${OUT}/restyle-pattern.png` });
async function readPattern() {
  // Wait for playback to end ("Repeat…"), then read + reset the recorder.
  for (let i = 0; i < 100; i++) {
    const s = ((await page.locator('[data-testid="pattern-status"]').textContent().catch(() => "")) ?? "").trim();
    if (s.startsWith("Repeat")) break;
    await sleep(100);
  }
  return page.evaluate(() => { const s = window.__litSeq ?? []; window.__litSeq = []; window.__litLast = -1; return s; });
}
for (let round = 1; round <= 3; round++) {
  const pattern = await readPattern();
  check(`round ${round} playback observed (${pattern.length} lights)`, pattern.length === [3, 5, 7][round - 1], pattern.join(","));
  // Repeat it: tap each light, and check it goes dark again after the flash.
  // (On the final tap of round 3 the game finishes and unmounts, so there is
  // nothing left to check — the result screen itself proves the tap landed.)
  let stayedLit = false;
  for (const index of pattern) {
    await page.locator('[data-testid="vault-light"]').nth(index).click();
    await sleep(320);
    if (await page.locator('[data-testid="test-result"]').count()) break;
    const bg = await page.locator('[data-testid="vault-light"]').nth(index).evaluate((el) => el.style.background);
    if (bg) stayedLit = true;
  }
  check(`round ${round} tapped lights do not stay lit`, !stayedLit);
  await sleep(400);
}
const patternResult = await resultText();
check("code buster finishes with a patterns score", /^\d\/3$/.test(patternResult.trim()), patternResult);

// ---------- 5. Time Hold ----------
await openGame("holdtime");
check("time hold renders the coin medallion", await page.locator('[data-testid="hold-button"]').isVisible());
check("time hold matches the mock-up (ridged medal, £ mark, press & hold)", (await page.locator(".coin-medal").count()) === 1 && ((await page.locator(".cf-pound").textContent()) ?? "") === "£" && ((await page.locator(".cf-sub").textContent()) ?? "").includes("PRESS & HOLD"));
const sweep = page.locator(".hold-sweep");
check("sweep ring present during glow", await sweep.count() === 1);
const off1 = await page.evaluate(() => {
  const arc = document.querySelector(".hold-arc");
  return arc ? parseFloat(getComputedStyle(arc).strokeDashoffset) : -1;
});
await sleep(600);
const off2 = await page.evaluate(() => {
  const arc = document.querySelector(".hold-arc");
  return arc ? parseFloat(getComputedStyle(arc).strokeDashoffset) : -1;
});
check("sweep ring fills as the target runs", off1 > 0 && off2 >= 0 && off2 < off1, `${off1} -> ${off2}`);
await page.screenshot({ path: `${OUT}/restyle-hold-glow.png` });
for (let round = 1; round <= 3; round++) {
  // Wait for the Hold phase, confirm the sweep is gone (blind hold).
  for (let i = 0; i < 60; i++) {
    if (((await page.locator('[data-testid="hold-button"] .cf-word').textContent()) ?? "").trim() === "Hold") break;
    await sleep(150);
  }
  check(`round ${round} sweep gone in hold phase (blind)`, await page.locator(".hold-sweep").count() === 0);
  const btn = page.locator('[data-testid="hold-button"]');
  await btn.dispatchEvent("pointerdown");
  await sleep(1000);
  await btn.dispatchEvent("pointerup");
  await sleep(400);
}
const holdResult = await resultText();
check("time hold finishes with an average difference", /^\d+\.\d{2}s off$/.test(holdResult.trim()), holdResult);

// ---------- 6. Memory Grid ----------
await openGame("memgrid");
check("memory grid renders the tray", await page.locator('[data-testid="memory-grid"]').isVisible());
check("memory grid matches the mock-up (ingot tray, bars-lit pill, gold lock-in)", (await page.locator(".ingot-tray").count()) === 1 && ((await page.locator('[data-testid="memory-grid"] .pill').nth(1).textContent()) ?? "").includes("BARS LIT"));
for (let round = 1; round <= 3; round++) {
  // Show phase: record the gold cells.
  let gold = [];
  for (let i = 0; i < 20; i++) {
    gold = await page.evaluate(() => [...document.querySelectorAll('[data-testid="grid-cell"]')].map((el, idx) => (el.classList.contains("lit") ? idx : -1)).filter((v) => v >= 0));
    if (gold.length > 0) break;
    await sleep(100);
  }
  check(`round ${round} reveal shows gold bars (${gold.length})`, gold.length === [4, 6, 10][round - 1], gold.join(","));
  // Au stamp on a gold cell (the bar's own text, visible when lit).
  const stamp = await page.evaluate(() => {
    const cell = document.querySelector('[data-testid="grid-cell"].lit');
    return cell ? (cell.textContent ?? "").trim() : "";
  });
  check(`round ${round} gold bars carry the Au stamp`, stamp === "Au", stamp);
  if (round === 1) await page.screenshot({ path: `${OUT}/restyle-memgrid.png` });
  // Wait for tap phase, tap the same cells, lock in.
  await page.locator('[data-testid="grid-lock"]').waitFor({ timeout: 5000 });
  for (const index of gold) await page.locator('[data-testid="grid-cell"]').nth(index).click();
  const sel = await page.evaluate(() => [...document.querySelectorAll('[data-testid="grid-cell"]')].some((el) => el.classList.contains("sel")));
  check(`round ${round} tapped bars read as picked`, sel);
  await page.locator('[data-testid="grid-lock"]').click();
  await sleep(400);
}
const gridResult = await resultText();
check("memory grid finishes with acc/ds acc/ds acc/ds text", /^\d+\/\d+ \d+\/\d+ \d+\/\d+$/.test(gridResult.trim()), gridResult);

// ---------- Light regression: two untouched games still mount ----------
await openGame("fast");
check("untouched Cash Count Frenzy still mounts", await page.locator('[data-testid="play"]').isVisible());
await openGame("quiz");
check("untouched Kuiz Time! still mounts", await page.locator('[data-testid="quiz"]').isVisible());

check("no console errors or page errors", errors.length === 0, errors.slice(0, 5).join(" | "));
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
