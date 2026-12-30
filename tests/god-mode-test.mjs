// God mode test (dev only).
// Part A (UI): title tap -> confirm box -> name + bots -> straight into a
// game with god mode on, no Roll button, tap Hackney to move there and trigger
// the buy prompt.
// Part B (API): drive a god-mode game until both players own a property,
// then godMove the current player to Auction (space 24) and check the
// auction opens.
import { chromium } from "playwright";
import { SPACES } from "../src/shared/board.ts";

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

// ---------- Part A: UI ----------
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(BASE, { waitUntil: "networkidle" });
await page.locator('[data-testid="god-mode-title"]').click();
check("title tap opens god mode confirm box", await page.locator('[data-testid="god-confirm"]').isVisible());
await page.locator('[data-testid="god-confirm"]').click();
check("confirm shows name + bot picker", await page.locator('[data-testid="player-name"]').isVisible() && (await page.locator('[data-testid="bot-count"] button').count()) >= 1);
await page.locator('[data-testid="player-name"]').fill("Kiren");
await page.locator('[data-testid="bot-count"] button', { hasText: "1" }).click();
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
check("straight into the game (board appears, no lobby)", true);
const ids = await page.evaluate(() => {
  const keys = Object.keys(sessionStorage).filter((k) => k.startsWith("pp-room-"));
  return { playerId: sessionStorage.getItem("pp-player"), code: keys[0]?.replace("pp-room-", "") ?? "" };
});
check("room code + player id readable", Boolean(ids.code && ids.playerId), JSON.stringify(ids));
const roomA = (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;
check("god mode is on for this table", roomA.table.settings.god === true, JSON.stringify(roomA.table.settings));
check("no Roll button in god mode", (await page.locator('[data-testid="roll"]').count()) === 0);
// Tap Hackney (space 3) to move the current player's token there. Wait until
// it is Kiren's turn first — the turn order is shuffled.
let roomNow = roomA;
for (let i = 0; i < 60; i++) {
  roomNow = (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;
  if (roomNow.table.phase === "turn" && roomNow.table.seats[roomNow.table.turn]?.id === ids.playerId) break;
  await sleep(500);
}
const meNow = roomNow.table.seats.find((s) => s.id === ids.playerId);
const isMyTurnNow = roomNow.table.phase === "turn" && roomNow.table.seats[roomNow.table.turn]?.id === ids.playerId;
if (isMyTurnNow && meNow.pos !== 3 && meNow.jail === 0) {
  await page.locator(".cell", { hasText: "Hackney" }).first().click();
  await page.waitForFunction(() => document.querySelector('[data-testid="buy"]') || document.querySelector('[data-testid="pass"]'), { timeout: 8000 }).catch(() => null);
  const after = (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;
  const moved = after.table.seats.find((s) => s.id === ids.playerId);
  check("tap moves the current player's token to Hackney", moved.pos === 3, `pos=${moved.pos}`);
  check("landing resolves (buy prompt for Hackney)", after.table.phase === "buy" || (await page.locator('[data-testid="buy"]').count()) > 0, `phase=${after.table.phase}`);
} else {
  check("tap moves the current player's token to Hackney", false, `phase=${roomNow.table.phase} myTurn=${isMyTurnNow} pos=${meNow.pos} jail=${meNow.jail}`);
  check("landing resolves (buy prompt for Hackney)", false, "skipped");
}
await page.screenshot({ path: `${OUT}/god-mode.png` });
await browser.close();

// ---------- Part B: API, godMove to Auction ----------
const KIREN = crypto.randomUUID();
const created = await api({ action: "create", name: "Kiren", playerId: KIREN, bots: 1 });
const code = created.room.code;
await api({ action: "act", code, playerId: KIREN, command: {
  type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500,
  sellToSurvive: false, partyChest: true, chestInstead: "fortune",
  chestGames: undefined, chat: true, god: true,
} });
await api({ action: "act", code, playerId: KIREN, command: { type: "start" } });
let scoredSeed = null;
let godMoved = false;
for (let i = 0; i < 700 && !godMoved; i++) {
  const { room } = await api({ action: "poll", code, playerId: KIREN });
  const t = room.table;
  if (t.phase === "over") { console.log("GAME OVER before godMove test"); break; }
  if (t.phase === "auction" && t.auction) { await sleep(400); continue; }
  const me = t.seats.find((s) => s.id === KIREN);
  const rita = t.seats.find((s) => s.bot);
  const myTurn = t.seats[t.turn]?.id === KIREN;
  const kirenOwns = t.lots.filter((lot) => lot.owner === KIREN).length;
  const ritaOwns = t.lots.filter((lot) => lot.owner === rita?.id).length;
  // Once both own a property and it is Kiren's turn, godMove to Auction.
  if (t.phase === "turn" && myTurn && kirenOwns >= 1 && ritaOwns >= 1 && me.jail === 0) {
    await api({ action: "act", code, playerId: KIREN, command: { type: "godMove", space: 24 } });
    await sleep(600);
    const after = (await api({ action: "poll", code, playerId: KIREN })).room;
    const moved = after.table.seats.find((s) => s.id === KIREN);
    check("godMove moves the token to Auction", moved.pos === 24, `pos=${moved.pos}`);
    check("godMove to Auction opens the auction", after.table.phase === "auction" && after.table.auction?.landerId === KIREN, `phase=${after.table.phase}`);
    check("auction sign + cards would show (auction state set)", Boolean(after.table.auction));
    godMoved = true;
    break;
  }
  try {
    if (t.phase === "turn" && myTurn) {
      if (me.justJailed && me.jail > 0) {
        await api({ action: "act", code, playerId: KIREN, command: me.cash >= 150 ? { type: "jailPay" } : { type: "jailStay" } });
      } else if (me.jail > 0) {
        // wait
      } else {
        await api({ action: "act", code, playerId: KIREN, command: { type: "roll" } });
      }
    } else if (t.phase === "buy" && myTurn) {
      const space = SPACES[me.pos];
      const price = space && (space.kind === "city" || space.kind === "public") ? space.price : 99999;
      await api({ action: "act", code, playerId: KIREN, command: me.cash - price >= 100 ? { type: "buy" } : { type: "pass" } });
    } else if (t.phase === "card" && myTurn) {
      await api({ action: "act", code, playerId: KIREN, command: { type: "cardPass" } });
    } else if (t.phase === "debt") {
      const due = t.dues[0];
      if (due?.from === KIREN) {
        const owned = t.lots.map((lot, idx) => ({ lot, idx })).filter(({ lot }) => lot.owner === KIREN).map(({ idx }) => idx).sort((a, b) => (SPACES[a]?.price ?? 0) - (SPACES[b]?.price ?? 0));
        if (owned.length) await api({ action: "act", code, playerId: KIREN, command: { type: "sell", space: owned[0] } });
      }
    } else if (t.phase === "chest" && t.chest) {
      if (!t.chest.playAt) {
        if (!t.chest.ready?.includes(KIREN)) await api({ action: "act", code, playerId: KIREN, command: { type: "ready" } });
      } else if (scoredSeed !== t.chest.seed) {
        scoredSeed = t.chest.seed;
        await api({ action: "score", code, playerId: KIREN, native: 0, text: "0" });
      }
    }
  } catch (err) {
    if (!/not your turn|can't|Wait a moment/i.test(err.message)) console.log("act error:", err.message);
  }
  await sleep(400);
}
if (!godMoved) check("godMove to Auction opens the auction", false, "never reached a state where both own a property");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
