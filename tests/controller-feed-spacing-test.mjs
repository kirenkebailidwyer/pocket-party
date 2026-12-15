// Controller feed words-together regression (2026-12-15).
// The TV-mode phone controller feed rendered "Kirenbought Grenoble"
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
  check("controller feed renders a non-breaking space after the name", ctrl.includes('className="ctrl-feed-name"') && ctrl.includes('"\\u00A0"'));
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  check("feed row carries word-spacing so gaps read as spaces", /\.ctrl-feed-row \{[^}]*word-spacing: 0\.12em;/.test(css));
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

await tv.goto(BASE, { waitUntil: "networkidle" });
await tv.locator('[data-testid="menu-tv"]').click();
await tv.locator('[data-testid="create-tv"]').click();
await tv.locator('[data-testid="room-code"]').waitFor({ timeout: 5000 });
const code = ((await tv.locator('[data-testid="room-code"]').textContent()) ?? "").trim();
check("TV room created", /^[A-Z0-9]{4}$/.test(code), code);

async function join(page, name) {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="menu-join"]').click();
  await page.locator('[data-testid="player-name"]').fill(name);
  await page.locator('[data-testid="join-code"]').fill(code);
  await page.locator('[data-testid="join-go"]').click();
  await page.locator('[data-testid="player-list"]').waitFor({ timeout: 5000 });
}
await join(phone1, "Kiren");
await join(phone2, "Sofia");
await tv.locator('[data-testid="start-game"]').scrollIntoViewIfNeeded();
await tv.locator('[data-testid="start-game"]').click();
await phone1.locator('[data-testid="controller"]').waitFor({ timeout: 8000 });
await sleep(2000);

async function feedRows(page) {
  return page.evaluate(() => [...document.querySelectorAll(".ctrl-feed-row")].map((row) => {
    const nameEl = row.querySelector(".ctrl-feed-name");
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

for (const [label, page] of [["phone1", phone1], ["phone2", phone2]]) {
  const rows = await feedRows(page);
  const first = rows.find((r) => /goes first\./.test(r.innerText));
  check(`${label}: goes-first line spaced in text`, !!first && /(Kiren|Sofia) goes first\./.test(first.innerText), JSON.stringify(rows));
  check(`${label}: goes-first visual gap after name >= 3.2px`, !!first && first.gap >= 3.2, `gap=${first?.gap}`);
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
        bought = (await page.locator('[data-testid^="mini-deed-"]').count()) > 0;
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

for (const [label, page] of [["phone1", phone1], ["phone2", phone2]]) {
  const rows = await feedRows(page);
  const buyRow = rows.find((r) => / bought .+ for £[\d,]+\./.test(r.innerText));
  check(`${label}: bought line spaced in text`, !!buyRow, JSON.stringify(rows.map((r) => r.innerText)));
  check(`${label}: bought visual gap after name >= 3.2px`, !!buyRow && buyRow.gap >= 3.2, `gap=${buyRow?.gap}`);
  check(`${label}: every feed row gap >= 3.2px`, rows.length > 0 && rows.every((r) => r.gap >= 3.2), JSON.stringify(rows));
}

// Spot-check shorter iPhone heights: gap holds, rows stay on screen.
for (const height of [684, 660]) {
  await phone1.setViewportSize({ width: 390, height });
  await sleep(600);
  const rows = await feedRows(phone1);
  check(`390x${height}: feed gaps hold, rows within screen`, rows.length > 0 && rows.every((r) => r.gap >= 3.2 && r.rowLeft >= 0 && r.rowRight <= 390), JSON.stringify(rows));
}
await phone1.setViewportSize({ width: 390, height: 844 });
await sleep(600);
await phone1.screenshot({ path: SHOT });
console.log("screenshot", SHOT);
check("no console/page errors", errors.length === 0, errors.slice(0, 5).join(" | "));
await browser.close();
console.log(`\ntotal: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
