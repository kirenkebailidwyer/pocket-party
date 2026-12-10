// Proof screenshot: main screen with translucent boxes + 378x378 board.
// Run: PORT=3000 npm start, then node --experimental-strip-types tests/shot-topbar.mjs
// Drives two buys in god mode so the ledger shows two rows, then screenshots
// the full 390x844 viewport and prints the measured board size + box backgrounds.
import { chromium } from "playwright";
import { SPACES } from "../src/shared/board.ts";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });

async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

await page.goto(BASE, { waitUntil: "networkidle" });
await page.locator('[data-testid="god-mode-title"]').click();
await page.locator('[data-testid="god-confirm"]').click();
await page.locator('[data-testid="player-name"]').fill("Kiren");
await page.locator('[data-testid="bot-count"] button', { hasText: "1" }).click();
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
const ids = await page.evaluate(() => {
  const keys = Object.keys(sessionStorage).filter((k) => k.startsWith("pp-room-"));
  return { playerId: sessionStorage.getItem("pp-player"), code: keys[0]?.replace("pp-room-", "") ?? "" };
});
const pollRoom = async () => (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;

// Drive Kiren to buy Delhi then Bangkok (godMove + buy), letting the bot act.
for (const name of ["Delhi", "Bangkok"]) {
  const target = SPACES.findIndex((s) => s.name === name);
  const deadline = Date.now() + 60000;
  let moved = false;
  while (Date.now() < deadline) {
    const t = (await pollRoom()).table;
    const myTurn = t.seats[t.turn]?.id === ids.playerId;
    if (!moved && t.phase === "turn" && myTurn) {
      await api({ action: "act", code: ids.code, playerId: ids.playerId, command: { type: "godMove", space: target } });
      moved = true;
    } else if (moved && t.phase === "buy" && myTurn) {
      await api({ action: "act", code: ids.code, playerId: ids.playerId, command: { type: "buy" } });
      break;
    } else if (t.phase === "turn" && !myTurn) {
      await api({ action: "act", code: ids.code, playerId: ids.playerId, command: { type: "roll" } }).catch(() => undefined);
    } else if (t.phase === "buy" && !myTurn) {
      await api({ action: "act", code: ids.code, playerId: ids.playerId, command: { type: "pass" } }).catch(() => undefined);
    }
    await sleep(400);
  }
  await sleep(1200);
}

const m = await page.evaluate(() => {
  const r = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { w: Math.round(b.width), h: Math.round(b.height), bg: getComputedStyle(el).backgroundColor };
  };
  return {
    board: r('[data-testid="board"]'),
    hud: r('[data-testid="hud"]'),
    hudBtn: (() => { const el = document.querySelector('[data-testid="hud-line-1"] button'); return el ? getComputedStyle(el).backgroundColor : null; })(),
    ledger: r('[data-testid="receipt-bar"]'),
    who: r(".who"),
    ledgerRows: document.querySelectorAll('[data-testid="receipt-row"]').length,
  };
});
console.log(JSON.stringify(m, null, 2));
await page.screenshot({ path: `${OUT}/topbar-translucent.png` });
console.log("ERRORS:", JSON.stringify(errors));
await browser.close();
if (m.board?.w !== 378 || m.board?.h !== 378) { console.log("BOARD SIZE WRONG"); process.exit(1); }
if (errors.length) process.exit(1);
console.log("OK");
