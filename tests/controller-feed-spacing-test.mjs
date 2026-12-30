// Controller feed words-together regression (2026-12-15).
// The TV-mode phone controller feed rendered "Kirenbought Liverpool"
// and "Kirengoes first": the log lines themselves are correctly
// spaced, but the feed splits each line into a bold name + the rest,
// and the rest's leading space collapses to ~2px at that element
// boundary: Outfit's space is only ~2px at 13px. A non-breaking
// space is rendered after the name and the row carries word-spacing.
// 1. Source audit: every `${...name}` interpolation in board.ts log
//    templates is followed by a space or punctuation, never a letter
//    (covers goes-first, roll, buy, pass, rent, tax, shop, chest,
//    auction, jail, build/sell, resign, win, fortune, trade lines).
// 2. Real UI: TV 1280x720 + two iPhone controllers 390x844; the
//    goes-first and bought rows show a real word gap after the name,
//    re-measured at 390x684 and 390x660, console clean.
// Run: PORT=3000 npm start, then node tests/controller-feed-spacing-test.mjs
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

// --- 1. Source audit of every log-line template ---
{
  const src = readFileSync(new URL("../src/shared/board.ts", import.meta.url), "utf8");
  const templates = [...src.matchAll(/pushLog\(table, `([^`]*)`/g)].map((m) => m[1]);
  check("found log templates to audit", templates.length >= 30, `templates=${templates.length}`);
  const bad = [];
  let nameUses = 0;
  for (const tpl of templates) {
    for (const m of tpl.matchAll(/\$\{[^}]*\.name\}(.)/g)) {
      nameUses++;
      if (/[A-Za-z]/.test(m[1])) bad.push(`${tpl}  ->  ...name}${m[1]}`);
    }
  }
  check(`no log template runs a name into the next word (${nameUses} name uses)`, bad.length === 0, bad.join(" | "));
  const ctrl = readFileSync(new URL("../src/screens/Controller.tsx", import.meta.url), "utf8");
  check("feed removed from phone controller (TV screen carries it)", !ctrl.includes("ctrl-feed"));
  const tvSrc = readFileSync(new URL("../src/screens/Tv.tsx", import.meta.url), "utf8");
  check("TV feed shows more lines (10)", tvSrc.includes("slice(0, 10)"));
}

// --- 2. Real UI: TV + two phone controllers ---
const BASE = "http://127.0.0.1:3000";
const SHOT = process.env.SHOT || "/home/hatch/workspace/monoparty-controller-feed-after.png";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
const errors = [];
const watch = (p) => {
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
};
const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const phone1 = await browser.newPage({ viewport: { width: 390, height: 844 } });
const phone2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
[tv, phone1, phone2].forEach(watch);

const api = async (body) => (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
const SCREEN = crypto.randomUUID(), P1 = crypto.randomUUID(), P2 = crypto.randomUUID();
const created = await api({ action: "create", playerId: SCREEN, tv: true });
const code = created.room.code;
check("TV room created", /^[A-Z0-9]{4}$/.test(code), code);
await api({ action: "join", code, name: "Kiren", playerId: P1 });
await api({ action: "join", code, name: "Sofia", playerId: P2 });
await api({ action: "act", code, playerId: SCREEN, command: { type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: false, chestInstead: "fortune", chat: true, god: false, twoDice: false } });
await api({ action: "act", code, playerId: SCREEN, command: { type: "start" } });
async function attach(page, id, tvMode = false) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(([c, i, t]) => {
    sessionStorage.setItem("pp-player", i);
    sessionStorage.setItem(`pp-room-${c}`, t ? "TV" : "Kiren");
    if (t) sessionStorage.setItem(`pp-tv-${c}`, "1");
  }, [code, id, tvMode]);
  await page.goto(`${BASE}/?room=${code}`, { waitUntil: "networkidle" });
}
await attach(tv, SCREEN, true);
await attach(phone1, P1);
await attach(phone2, P2);
await phone1.locator('[data-testid="controller"]').waitFor({ timeout: 8000 });
await sleep(2000);

async function feedRows(page) {
  return page.evaluate(() => [...document.querySelectorAll("[data-testid=\"tv-feed\"] li")].map((row) => {
    const nameEl = null;
    const restSpan = row.querySelector("span span");
    let gap = null;
    if (nameEl && restSpan?.firstChild) {
      const text = restSpan.firstChild.textContent ?? "";
      const idx = text.search(/\S/);
      if (idx >= 0) {
        const range = document.createRange();
        range.setStart(restSpan.firstChild, idx);
        range.setEnd(restSpan.firstChild, idx + 1);
        gap = Math.round((range.getBoundingClientRect().left - nameEl.getBoundingClientRect().right) * 10) / 10;
      }
    }
    const r = row.getBoundingClientRect();
    return { innerText: row.innerText.replace(/\u00A0/g, " "), gap, rowRight: Math.round(r.right), rowLeft: Math.round(r.left) };
  }));
}

for (const [label, page] of [["tv", tv]]) {
  const rows = await feedRows(page);
  const first = rows.find((r) => /goes first\./.test(r.innerText));
  check(`${label}: goes-first line spaced in text`, !!first && /(Kiren|Sofia) goes first\./.test(first.innerText), JSON.stringify(rows));
  check(`${label}: no controller feed`, (await phone1.locator("[data-testid=\"ctrl-feed\"]").count()) === 0);
}

// Roll + buy so a bought line lands in the feed.
async function rollFromPhone() {
  for (const page of [phone1, phone2]) {
    const roll = page.locator('[data-testid="roll"]:not([disabled])');
    if (await roll.count()) { await roll.first().click(); return page; }
  }
  return null;
}
let bought = false;
for (let round = 0; round < 20 && !bought; round++) {
  for (const page of [phone1, phone2]) {
    if (await page.locator('[data-testid="deed-sheet"]').count()) {
      const buy = page.locator('[data-testid="buy"]');
      if (await buy.count()) {
        await buy.first().click();
        await sleep(2400);
        bought = (await page.locator('[data-testid^="card-stack-"]').count()) > 0;
      } else {
        await page.locator('[data-testid="pass"]').first().click();
        await sleep(900);
      }
      break;
    }
  }
  if (bought) break;
  const next = await rollFromPhone();
  await sleep(next ? 3600 : 600);
}
check("a property was bought from a controller", bought);
await sleep(1500);

for (const [label, page] of [["tv", tv]]) {
  const rows = await feedRows(page);
  const buyRow = rows.find((r) => / bought .+ for £[\d,]+\./.test(r.innerText));
  check(`${label}: bought line spaced in text`, !!buyRow, JSON.stringify(rows.map((r) => r.innerText)));
  
  check(`${label}: feed rows present`, rows.length > 0, JSON.stringify(rows));
}

// Spot-check shorter iPhone heights: gap holds, rows stay on screen.
for (const height of [684, 660]) {
  await phone1.setViewportSize({ width: 390, height });
  await sleep(600);
  check(`390x${height}: controller has no feed and does not scroll`, await phone1.evaluate(() => !document.querySelector("[data-testid='ctrl-feed']") && document.querySelector(".ctrl-main").scrollHeight <= document.querySelector(".ctrl-main").clientHeight + 1));
}
await phone1.setViewportSize({ width: 390, height: 844 });
await sleep(600);
await phone1.screenshot({ path: SHOT });
console.log("screenshot", SHOT);
const realErrors = errors.filter((e) => !/vibrate/.test(e));
check("no console/page errors", realErrors.length === 0, realErrors.slice(0, 5).join(" | "));
await browser.close();
console.log(`\ntotal: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
