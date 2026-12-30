// Play Again polish test (item 5a) — UI proof against the local server.
// Run: PORT=3000 npm start, then node --experimental-strip-types tests/play-again-polish-test.mjs
// Drives a real game to "over" (the bot resigns, leaving the host last
// player standing), hits Play Again, and proves:
//  5a.1 die shows 1 before anyone rolls (pip count + screenshot)
//  5a.2 the reset fades (board gets .board-reset, opacity dips mid-fade)
//  5a.3 no stale bubble shows; the new game's first announcement appears
//  5a.4 seat order is identical before/after Play Again (same first player)
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });

// ---------- Create a room in the UI (host, 0 bots) ----------
await page.goto(BASE, { waitUntil: "networkidle" });
await page.locator('[data-testid="menu-create"]').click();
await page.locator('[data-testid="player-name"]').fill("Kiren");
await page.locator('[data-testid="bot-count"] button', { hasText: "0" }).click();
await page.locator('[data-testid="create-game"]').click();
await page.locator('[data-testid="start-game"]').waitFor({ timeout: 15000 });
const ids = await page.evaluate(() => {
  const keys = Object.keys(sessionStorage).filter((k) => k.startsWith("pp-room-"));
  return { playerId: sessionStorage.getItem("pp-player"), code: keys[0]?.replace("pp-room-", "") ?? "" };
});
check("room created in the UI", Boolean(ids.code && ids.playerId), JSON.stringify(ids));
const { code, playerId } = ids;

// A second human joins via the API (real UUID, so they can act), then the
// host starts the game and the second human resigns — the host is the
// last player standing, so the game ends on the real game-over screen.
// God mode is switched on in the lobby so the new game's first
// announcement can be driven deterministically after Play Again
// (godMove to Hackney, then buy) — it persists across the restart.
const ritaId = crypto.randomUUID();
await api({ action: "join", code, name: "Rita", playerId: ritaId });
let room = (await api({ action: "poll", code, playerId })).room;
check("second human joined", room.table.seats.length === 2, `seats=${room.table.seats.length}`);
await api({ action: "act", code, playerId, command: { type: "settings", ...room.table.settings, god: true } });
await api({ action: "act", code, playerId, command: { type: "start" } });
check("game started", true);
await api({ action: "act", code, playerId: ritaId, command: { type: "forfeit" } });

// ---------- Wait for game over ----------
let over = null;
for (let i = 0; i < 120; i++) {
  room = (await api({ action: "poll", code, playerId })).room;
  if (room.table.phase === "over") { over = room.table; break; }
  await sleep(500);
}
check("game reached over", over !== null, over ? `winner=${over.winnerId}` : "timed out waiting for over");
if (!over) {
  await page.screenshot({ path: `${OUT}/play-again-over-timeout.png` });
  console.log(`\n${passed} passed, ${failed} failed`);
  await browser.close();
  process.exit(1);
}
const seatsBefore = over.seats.map((seat) => seat.id);
const winnerBefore = over.winnerId;

// Wait for the end card (the animated view holds the board until the
// token finishes moving) and screenshot it.
await page.locator('[data-testid="play-again"]').waitFor({ timeout: 60000 });
await page.screenshot({ path: `${OUT}/play-again-end.png` });

// ---------- Play Again ----------
// Click, then watch for the reset fade: the board must pick up
// .board-reset and its opacity must dip below 1 mid-fade.
await page.locator('[data-testid="play-again"]').click();
let fadeSeen = false;
let minOpacity = 1;
const fadeStart = Date.now();
while (Date.now() - fadeStart < 8000) {
  const state = await page.evaluate(() => {
    const board = document.querySelector('[data-testid="board"]');
    if (!board) return null;
    return { resetting: board.classList.contains("board-reset"), opacity: Number(getComputedStyle(board).opacity) };
  });
  if (state?.resetting) {
    fadeSeen = true;
    minOpacity = Math.min(minOpacity, state.opacity);
    if (state.opacity < 0.9) break;
  }
  await sleep(50);
}
check("reset animates: board gets .board-reset during Play Again", fadeSeen);
check("reset animates: board opacity dips mid-fade", minOpacity < 0.9, `minOpacity=${minOpacity}`);
await page.screenshot({ path: `${OUT}/play-again-reset-mid.png` });

// Wait for the fade to finish and the fresh board to settle.
await page.waitForFunction(() => {
  const board = document.querySelector('[data-testid="board"]');
  return board && !board.classList.contains("board-reset") && getComputedStyle(board).opacity === "1";
}, { timeout: 10000 }).catch(() => null);
await sleep(500);

// ---------- 5a.3 (part 1): no stale bubble right after Play Again ----------
// The old game's last lines were the winner/end lines; nothing from the
// old game may show in a bubble in the new game.
let bubbleText = "";
for (let i = 0; i < 3; i++) {
  bubbleText = (await page.locator('[data-testid="bank-bubble"], [data-testid="space-bubble"]').allTextContents()).join(" | ");
  if (bubbleText) break;
  await sleep(300);
}
check("no stale bubble right after Play Again", !/wins|Game over|resigns|last player standing/i.test(bubbleText), bubbleText || "(no bubble showing)");

// ---------- 5a.1 + 5a.4: server state after Play Again ----------
// These run BEFORE any move in the new game: the die must still be the
// fresh-game default 1, and every token must still be on Start.
room = (await api({ action: "poll", code, playerId })).room;
const after = room.table;
check("new game is in turn phase with rolls reset", after.phase === "turn" && after.rolls === 0, `phase=${after.phase} rolls=${after.rolls}`);
check("die defaults to 1 after Play Again (server)", after.die === 1, `die=${after.die}`);
check("second die stays null after Play Again (server)", after.die2 === null, `die2=${after.die2}`);
check("seat order identical before/after Play Again", JSON.stringify(after.seats.map((s) => s.id)) === JSON.stringify(seatsBefore), `${seatsBefore.join(",")} -> ${after.seats.map((s) => s.id).join(",")}`);
check("same first player after Play Again", after.seats[0]?.id === seatsBefore[0], `first=${after.seats[0]?.id}`);
check("all tokens back on Start", after.seats.every((seat) => seat.pos === 0), after.seats.map((s) => s.pos).join(","));

// ---------- 5a.1: the die visibly shows 1 before anyone rolls ----------
const die = page.locator('[data-testid="die"]');
await die.waitFor({ timeout: 10000 });
const pips = await die.locator(".pips i").count();
check("die is visible before the first roll", await die.isVisible());
check("die shows exactly 1 pip", pips === 1, `pips=${pips}`);
await page.screenshot({ path: `${OUT}/play-again-die-1.png` });

// ---------- 5a.3 (part 2): the new game's first announcement ----------
// "goes first" is deliberately suppressed in both bubbles (SpaceBubble
// filters it, BankBubble only shows picture announcements), so the new
// game's first bubble-able announcement is driven instead: godMove to
// Hackney and buy it. The new announcement must be the buy line, with no
// old-game text.
await api({ action: "act", code, playerId, command: { type: "godMove", space: 3 } });
room = (await api({ action: "poll", code, playerId })).room;
check("godMove to Hackney opens the buy prompt", room.table.phase === "buy", `phase=${room.table.phase}`);
await api({ action: "act", code, playerId, command: { type: "buy" } });
bubbleText = "";
for (let i = 0; i < 40; i++) {
  bubbleText = (await page.locator('[data-testid="bank-bubble"], [data-testid="space-bubble"]').allTextContents()).join(" | ");
  if (/bought/.test(bubbleText)) break;
  await sleep(300);
}
check("new game's first announcement appears as a bubble", /bought Hackney/.test(bubbleText), bubbleText);
check("no bubble shows old-game (winner/end) text", !/wins|Game over|resigns|last player standing/i.test(bubbleText), bubbleText);
await page.screenshot({ path: `${OUT}/play-again-bubble.png` });

check("zero page/console errors", errors.length === 0, errors.join(" ; "));
console.log(`\n${passed} passed, ${failed} failed`);
await browser.close();
if (failed) process.exit(1);
