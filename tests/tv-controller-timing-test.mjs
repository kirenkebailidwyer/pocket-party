// TV controller timing: the controller must NOT update before the
// counter finishes moving on the TV. Regression test for the poll-skew
// hole (Job 3b): the TV host and the phones poll every 1s and the
// rolling phone learns its roll at once from its send() response, so
// before the fix the controller's cash / turn / Roll button could update
// up to ~1s before the TV token stopped. The controller's delayed view
// now waits out one poll interval before playing a newly-seen state.
// Run with: node tests/tv-controller-timing-test.mjs (needs the server
// on http://127.0.0.1:3000).
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

const browser = await chromium.launch();
const errors = [];
const watch = (page) => {
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });
};
const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const phone1 = await browser.newPage({ viewport: { width: 390, height: 844 } });
const phone2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
watch(tv); watch(phone1); watch(phone2);
const phones = [phone1, phone2];

await tv.goto(BASE, { waitUntil: "networkidle" });
await tv.locator('[data-testid="menu-tv"]').click();
await tv.locator('[data-testid="create-tv"]').click();
await tv.locator('[data-testid="room-code"]').waitFor({ timeout: 5000 });
const code = ((await tv.locator('[data-testid="room-code"]').textContent()) ?? "").trim();

async function joinPhone(page, name, colorId) {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="menu-join"]').click();
  await page.locator('[data-testid="player-name"]').fill(name);
  await page.locator('[data-testid="join-code"]').fill(code);
  await page.locator('[data-testid="join-go"]').click();
  await page.locator('[data-testid="player-list"]').waitFor({ timeout: 5000 });
  if (colorId) {
    await page.locator(`[data-testid="color-${colorId}"]`).click();
    await sleep(400);
  }
}
await joinPhone(phone1, "Kiren", null);
await joinPhone(phone2, "Sofia", "orange");
await tv.locator('[data-testid="start-game"]').click();
await phone1.locator('[data-testid="controller"]').waitFor({ timeout: 8000 });
await sleep(500);

// Deal with whatever a roll landed on, so the game keeps moving.
async function settle() {
  for (const page of phones) {
    if (await page.locator('[data-testid="deed-sheet"]').count()) {
      const buy = page.locator('[data-testid="buy"]');
      if (await buy.count()) await buy.first().click();
      else await page.locator('[data-testid="pass"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="auction-pass"]').count()) {
      await page.locator('[data-testid="auction-pass"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="card-pass"]').count()) {
      await page.locator('[data-testid="card-pass"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="jail-stay"]').count()) {
      await page.locator('[data-testid="jail-stay"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="chest-next"]').count()) {
      await page.locator('[data-testid="chest-next"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="chest-ready-btn"]').count()) {
      await page.locator('[data-testid="chest-ready-btn"]').first().click();
      await sleep(600);
      return true;
    }
  }
  return false;
}

async function ctrlSnapshot(page) {
  return page.evaluate(() => {
    const txt = (sel) => document.querySelector(sel)?.textContent?.trim() ?? "";
    const die = document.querySelector('[data-testid="ctrl-dice"]');
    const pips = die ? die.querySelectorAll(".pips i").length : -1;
    const roll = document.querySelector('[data-testid="roll"]');
    return {
      cash: txt(".ctrl-money b"),
      turn: txt('[data-testid="ctrl-turn"]'),
      deed: !!document.querySelector('[data-testid="deed-sheet"]'),
      feed: txt('[data-testid="ctrl-feed"]'),
      pips,
      rollText: roll ? roll.textContent.trim() : "gone",
    };
  });
}
// Every token on the TV (either player's token can be the mover).
async function tvTokenBoxes(page) {
  return page.evaluate(() => {
    const out = {};
    for (const el of document.querySelectorAll('[data-testid^="token-"]')) {
      const r = el.getBoundingClientRect();
      out[el.getAttribute("data-testid")] = `${Math.round(r.x * 10) / 10},${Math.round(r.y * 10) / 10}`;
    }
    return out;
  });
}
const sameSnap = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameBoxes = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function rollFromPhone() {
  for (const page of phones) {
    if (await page.locator('[data-testid="roll"]:not([disabled])').count()) return page;
  }
  return null;
}

const deltas = [];
for (let i = 0; i < 6; i += 1) {
  const roller = await rollFromPhone();
  if (!roller) { await settle(); await sleep(700); continue; }
  const before = await ctrlSnapshot(roller);
  const t0 = Date.now();
  await roller.locator('[data-testid="roll"]:not([disabled])').first().click();
  let tCtrlMoving = null;
  let tCtrlUpdate = null;
  let tTvFirstMove = null;
  let tTvDone = null;
  let lastBoxes = await tvTokenBoxes(tv);
  let lastBoxChange = Date.now();
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const now = Date.now();
    const snap = await ctrlSnapshot(roller);
    if (tCtrlMoving === null && snap.rollText.includes("MOVING")) tCtrlMoving = now - t0;
    // Post-move state: anything that only changes when the delayed table
    // lands — but NOT the MOVING… intermediate state.
    if (tCtrlUpdate === null && !sameSnap(snap, before) && !snap.rollText.includes("MOVING")) tCtrlUpdate = now - t0;
    const boxes = await tvTokenBoxes(tv);
    if (!sameBoxes(boxes, lastBoxes)) {
      if (tTvFirstMove === null) tTvFirstMove = now - t0;
      lastBoxes = boxes;
      lastBoxChange = now;
    }
    if (tTvFirstMove !== null && tTvDone === null && now - lastBoxChange > 400) tTvDone = lastBoxChange - t0;
    if (tCtrlUpdate !== null && tTvDone !== null) break;
    await sleep(50);
  }
  console.log(`roll ${i + 1}: ctrl MOVING… at ${tCtrlMoving}ms, ctrl post-move at ${tCtrlUpdate}ms, tv token first moves ${tTvFirstMove}ms, tv token stops ${tTvDone}ms, delta ${tCtrlUpdate !== null && tTvDone !== null ? tCtrlUpdate - tTvDone : "n/a"}ms`);
  if (tCtrlUpdate !== null && tTvDone !== null) deltas.push(tCtrlUpdate - tTvDone);
  check(`roll ${i + 1}: Roll button locks to MOVING… promptly (no double-tap window)`, tCtrlMoving !== null && tCtrlMoving < 500, `tCtrlMoving=${tCtrlMoving}`);
  if (tCtrlUpdate !== null && tTvDone !== null) {
    check(`roll ${i + 1}: controller updates only after the TV token stops`, tCtrlUpdate - tTvDone >= -150, `delta=${tCtrlUpdate - tTvDone}ms`);
  } else {
    console.log(`roll ${i + 1}: skipped delta check (no clean move observed: ctrl=${tCtrlUpdate} tv=${tTvDone})`);
  }
  await sleep(1000);
  await settle();
  await sleep(500);
}

check("at least two clean rolls were measured", deltas.length >= 2, `measured=${deltas.length}`);
if (deltas.length) console.log("deltas (controller minus TV, ms):", deltas.join(", "));
check("no console errors or page errors", errors.length === 0, errors.slice(0, 5).join(" | "));
await browser.close();
console.log(`\ntotal: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
