// Fortune travel fly bug: after the token flies to the destination, the
// player must get Buy/Pass (or the correct destination action) and the game
// must proceed. Repro for the live bug reported 2026-12-09 ~23:30 GMT.
// Server part (no browser): node --experimental-strip-types tests/fortune-travel-test.mjs
// UI part (needs the local server): node tests/fortune-travel-test.mjs --ui
// Run both with: node --experimental-strip-types tests/fortune-travel-test.mjs --ui
import { addSeat, apply, emptyTable, SPACES, tick } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

// Rigged rng: returns the queued values in order, then 0.5.
function queueRng(values) {
  let i = 0;
  return () => (i < values.length ? values[i++] ?? 0.5 : 0.5);
}

// A fresh started table: Kiren (host) + Sofia, Kiren to move.
function freshTable() {
  const now = 1_000_000;
  const kiren = crypto.randomUUID();
  const sofia = crypto.randomUUID();
  const table = emptyTable(kiren, "Kiren", now);
  addSeat(table, sofia, "Sofia", now);
  apply(table, kiren, { type: "start" }, now, () => 0.5);
  const me = table.seats.find((s) => s.id === kiren);
  table.turn = table.seats.indexOf(me);
  table.turnStartedAt = now;
  return { table, kiren, sofia, now };
}

// Roll `die` from `from`, rigging the fortune draw to travel (rng 0.9 picks
// CARD_KINDS[7] = "travel") and the destination to the first stop, Glasgow
// (rng 0.0). Returns the table after the roll.
function rollToFortuneTravel({ table, kiren, now, from, die, rngValues = [0.9, 0.0] }) {
  const me = table.seats.find((s) => s.id === kiren);
  me.pos = from;
  apply(table, kiren, { type: "roll", flick: { x: 0, y: 0, seed: 1 } }, now + 1000, queueRng(rngValues), () => die);
  return table;
}

const FORTUNE = SPACES.findIndex((s) => s.kind === "fortune"); // 8
const GLASGOW = SPACES.findIndex((s) => s.name === "Glasgow"); // 25

// ---------- Case 1: travel to unowned Glasgow — the reported bug ----------
{
  const { table, kiren, now } = freshTable();
  const turnBefore = table.turn;
  rollToFortuneTravel({ table, kiren, now, from: FORTUNE - 1, die: 1 });
  const me = table.seats.find((s) => s.id === kiren);
  check("travel announced: pendingTravel set to Glasgow", table.pendingTravel?.to === GLASGOW, JSON.stringify(table.pendingTravel));
  check("travel announced: token still on Fortune", me.pos === FORTUNE, `pos=${me.pos}`);
  check("travel announced: turn has NOT passed to the next player", table.turn === turnBefore, `turn=${table.turn} before=${turnBefore}`);
  check("travel announced: fortune text says travels to Glasgow", table.fortune?.text?.includes("travels to Glasgow") ?? false, JSON.stringify(table.fortune));
  tick(table, now + 3500);
  check("after fly: token is on Glasgow", me.pos === GLASGOW, `pos=${me.pos}`);
  check("after fly: phase is buy", table.phase === "buy", `phase=${table.phase}`);
  check("after fly: turn is still the traveller", table.turn === turnBefore, `turn=${table.turn} before=${turnBefore}`);
  check("after fly: travel move recorded", table.moves.some((m) => m.travel && m.to === GLASGOW), JSON.stringify(table.moves.at(-1)));
  check("after fly: pendingTravel cleared", table.pendingTravel === null);
  // The traveller can now buy Glasgow.
  let bought = false;
  try {
    apply(table, kiren, { type: "buy" }, now + 3600, () => 0.5);
    bought = table.lots[GLASGOW]?.owner === kiren;
  } catch (err) { bought = false; }
  check("traveller buys Glasgow after landing", bought, `owner=${table.lots[GLASGOW]?.owner}`);
  check("after buy: turn passes to the next player", table.turn !== turnBefore, `turn=${table.turn}`);
}

// ---------- Case 2: travel to a property owned by someone else ----------
{
  const { table, kiren, sofia, now } = freshTable();
  table.lots[GLASGOW].owner = sofia;
  const cashBefore = table.seats.find((s) => s.id === kiren).cash;
  const turnBefore = table.turn;
  rollToFortuneTravel({ table, kiren, now, from: FORTUNE - 1, die: 1 });
  tick(table, now + 3500);
  const me = table.seats.find((s) => s.id === kiren);
  check("owned destination: rent was paid", me.cash < cashBefore, `cash=${me.cash} before=${cashBefore}`);
  check("owned destination: turn passes after landing", table.turn !== turnBefore, `turn=${table.turn}`);
  check("owned destination: phase is turn, not stuck", table.phase === "turn", `phase=${table.phase}`);
  check("owned destination: table unlocked", table.locked === false);
}

// ---------- Case 3: travel to an unowned property the traveller cannot afford ----------
{
  const { table, kiren, now } = freshTable();
  const me = table.seats.find((s) => s.id === kiren);
  me.cash = 10;
  const turnBefore = table.turn;
  rollToFortuneTravel({ table, kiren, now, from: FORTUNE - 1, die: 1 });
  tick(table, now + 3500);
  check("too poor: turn passes after landing", table.turn !== turnBefore, `turn=${table.turn} phase=${table.phase}`);
  check("too poor: phase is turn, not stuck", table.phase === "turn", `phase=${table.phase}`);
  check("too poor: table unlocked", table.locked === false);
}

// ---------- Case 4: rolled a 6, travelled, destination owned — roll again ----------
{
  const { table, kiren, sofia, now } = freshTable();
  table.lots[GLASGOW].owner = sofia;
  const turnBefore = table.turn;
  rollToFortuneTravel({ table, kiren, now, from: FORTUNE - 6, die: 6 });
  check("double roll: held (roll again) is set", table.held === true, `held=${table.held}`);
  tick(table, now + 3500);
  check("roll again: turn is still the traveller", table.turn === turnBefore, `turn=${table.turn}`);
  check("roll again: phase is turn and table unlocked", table.phase === "turn" && table.locked === false, `phase=${table.phase} locked=${table.locked}`);
}

// ---------- Case 5: travel to a property the traveller already owns ----------
{
  const { table, kiren, now } = freshTable();
  table.lots[GLASGOW].owner = kiren;
  const turnBefore = table.turn;
  rollToFortuneTravel({ table, kiren, now, from: FORTUNE - 1, die: 1 });
  tick(table, now + 3500);
  check("own property: turn passes after landing", table.turn !== turnBefore, `turn=${table.turn} phase=${table.phase}`);
  check("own property: phase is turn, not stuck", table.phase === "turn", `phase=${table.phase}`);
}

console.log(`\nserver: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

// ---------- UI part ----------
if (process.argv.includes("--ui")) {
  const { chromium } = await import("playwright");
  const BASE = "http://127.0.0.1:3000";
  const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function api(body) {
    const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
    return data;
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", (err) => console.log("PAGE ERROR:", String(err)));
  await page.goto(BASE, { waitUntil: "networkidle" });
  // God mode: straight into a game with 1 bot.
  await page.locator('[data-testid="god-mode-title"]').click();
  await page.locator('[data-testid="god-confirm"]').click();
  await page.locator('[data-testid="player-name"]').fill("Kiren");
  await page.locator('[data-testid="bot-count"] button', { hasText: "1" }).click();
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  const ids = await page.evaluate(() => {
    const keys = Object.keys(sessionStorage).filter((k) => k.startsWith("pp-room-"));
    return { playerId: sessionStorage.getItem("pp-player"), code: keys[0]?.replace("pp-room-", "") ?? "" };
  });
  check("ui: room code + player id readable", Boolean(ids.code && ids.playerId), JSON.stringify(ids));
  // God-move Kiren to Fortune until a travel card is drawn (1 in 8 per
  // draw; the bot takes its own turns in between via the client's polls).
  // A travel is spotted either mid-announcement (pendingTravel) or after
  // the fly (a travel move in moves + phase "buy").
  let travelled = false;
  for (let attempt = 0; attempt < 30 && !travelled; attempt++) {
    let room = (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;
    // Wait for Kiren's turn in phase "turn". A card-kind fortune (shop,
    // heist, etc.) parks the game in phase "card" until the player passes
    // it — pass it in the UI so the loop can keep drawing.
    let myTurn = false;
    for (let i = 0; i < 40; i++) {
      room = (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;
      if (room.table.phase === "turn" && room.table.seats[room.table.turn]?.id === ids.playerId) { myTurn = true; break; }
      if (room.table.phase === "buy" && room.table.moves.some((m) => m.travel)) { travelled = true; break; }
      if (room.table.phase === "card" && room.table.seats[room.table.turn]?.id === ids.playerId) {
        await page.locator('[data-testid="card-pass"]').first().click().catch(() => null);
      }
      await sleep(500);
    }
    if (travelled) break;
    if (!myTurn) break;
    // God-move to Fortune even if already standing on it: godMove
    // re-resolves the landing and draws another card.
    const movesBefore = room.table.moves.length;
    await page.locator(".cell", { hasText: "Fortune" }).first().click();
    // Watch for the travel announcement, then the fly + buy prompt.
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      room = (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;
      if (room.table.pendingTravel) { travelled = true; break; }
      if (room.table.moves.length > movesBefore && room.table.moves.some((m) => m.travel)) { travelled = true; break; }
      if (room.table.phase !== "turn") break; // a non-travel fortune: turn passed
    }
  }
  check("ui: a travel card was drawn", travelled);
  if (travelled) {
    // Announcement (1.5s) + fly (1.2s) + a poll: Buy/Pass should be up.
    await page.waitForFunction(() => document.querySelector('[data-testid="buy"]') || document.querySelector('[data-testid="pass"]'), { timeout: 15000 }).catch(() => null);
    const room = (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;
    const me = room.table.seats.find((s) => s.id === ids.playerId);
    check("ui: phase is buy after the fly lands", room.table.phase === "buy", `phase=${room.table.phase} pos=${me.pos}`);
    check("ui: turn is still Kiren after the fly lands", room.table.seats[room.table.turn]?.id === ids.playerId, `turn=${room.table.turn}`);
    check("ui: Buy button is visible", await page.locator('[data-testid="buy"]').isVisible(), `buy=${await page.locator('[data-testid="buy"]').count()} pass=${await page.locator('[data-testid="pass"]').count()}`);
    check("ui: Pass button is visible", await page.locator('[data-testid="pass"]').isVisible());
    await page.screenshot({ path: `${OUT}/fortune-travel-buy.png` });
    // Buy it, and the game proceeds to the next player.
    await page.locator('[data-testid="buy"]').click();
    await sleep(1200);
    const after = (await api({ action: "poll", code: ids.code, playerId: ids.playerId })).room;
    check("ui: buying the destination works and the turn moves on", after.table.lots[me.pos]?.owner === ids.playerId && after.table.seats[after.table.turn]?.id !== ids.playerId, `owner=${after.table.lots[me.pos]?.owner} turn=${after.table.turn}`);
  }
  await browser.close();
  console.log(`\ntotal: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}
