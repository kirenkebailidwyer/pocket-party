// Bubble-positions test (Part 2) — Playwright against the local server.
// Run: PORT=3000 npm start, then node tests/bubble-positions-test.mjs
// Proves at iPhone width (390px):
//  1. a text-only announcement bubbles from the fixed spot for the board
//     space that triggered it — LEFT for Newport->Watford (12-20), MIDDLE
//     round the bottom Waitrose->Hackney (21-31, 0-3), RIGHT for
//     Leeds->Newport (4-11) — measured against Kiren's reference shot:
//     middle 50%/26% upright with a tail down to the dome, left 30%/42%
//     tilted -18deg, right 70%/44% tilted +18deg, bubble ~38% of the board
//     wide, name in the mover's colour, SF Pro font, one bubble at a time.
//  2. Newport (12) comes out LEFT or RIGHT across runs and NEVER middle.
//  3. Picture announcements are unchanged: the buy still shows the central
//     BankBubble with its picture, and no dome bubble shows while it does.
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
const RED = "rgb(229, 57, 53)"; // #e53935, Kiren (host, seat 0)
const GOLD = "rgb(184, 134, 11)"; // #b8860b, Rita (bot, yellow seat darkened)

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });

async function newRoom(bots) {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="menu-create"]').click();
  await page.locator('[data-testid="player-name"]').fill("Kiren");
  await page.locator('[data-testid="bot-count"] button', { hasText: String(bots) }).click();
  await page.locator('[data-testid="create-game"]').click();
  await page.locator('[data-testid="start-game"]').waitFor({ timeout: 15000 });
  const ids = await page.evaluate(() => {
    const keys = Object.keys(sessionStorage).filter((k) => k.startsWith("pp-room-"));
    return { playerId: sessionStorage.getItem("pp-player"), code: keys[0]?.replace("pp-room-", "") ?? "" };
  });
  if (!ids.code || !ids.playerId) throw new Error(`room creation failed: ${JSON.stringify(ids)}`);
  return ids;
}
async function pollRoom(code, playerId) {
  return (await api({ action: "poll", code, playerId })).room;
}

// The dome bubble as the page shows it, with geometry against the board.
async function measureBubble() {
  return await page.evaluate(() => {
    const bubbles = [...document.querySelectorAll('[data-testid="space-bubble"]')];
    const board = document.querySelector('[data-testid="board"]');
    if (!board) return { count: bubbles.length, board: null };
    const br = board.getBoundingClientRect();
    if (!bubbles.length) return { count: 0, board: { w: br.width, h: br.height } };
    const el = bubbles[0];
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const m = new DOMMatrix(cs.transform);
    const angle = Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI);
    // Leaf spans carry the coloured player name (colorNames output).
    const names = [...el.querySelectorAll("span")]
      .filter((s) => s.children.length === 0 && (s.textContent ?? "").trim())
      .map((s) => ({ text: (s.textContent ?? "").trim(), color: getComputedStyle(s).color }));
    return {
      count: bubbles.length,
      text: (el.textContent ?? "").trim(),
      slot: el.getAttribute("data-slot"),
      cxPct: +(((r.left + r.width / 2 - br.left) / br.width) * 100).toFixed(1),
      cyPct: +(((r.top + r.height / 2 - br.top) / br.height) * 100).toFixed(1),
      wPct: +((r.width / br.width) * 100).toFixed(1),
      angle,
      tail: getComputedStyle(el, "::after").display !== "none",
      font: cs.fontFamily,
      names,
      board: { w: br.width, h: br.height },
    };
  });
}
async function waitBubble(match, timeoutMs = 12000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const m = await measureBubble();
    if (m.count > 0 && match.test(m.text ?? "")) return m;
    await sleep(120);
  }
  return await measureBubble();
}
// Wait for a turn where the current player can be god-moved (not jailed).
async function waitTurnReady(code, playerId, timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const room = await pollRoom(code, playerId);
    const t = room.table;
    if (t.phase === "over") throw new Error("game ended before the test finished");
    const cur = t.seats[t.turn];
    if (t.phase === "turn" && cur && cur.jail === 0) return room;
    await sleep(300);
  }
  throw new Error("no moveable turn within the timeout");
}
// If Kiren is stuck in a buy prompt, buy when it is cheap enough, else pass.
async function resolveBuyIfMine(code, playerId) {
  for (let i = 0; i < 20; i++) {
    const room = await pollRoom(code, playerId);
    const t = room.table;
    if (t.phase === "turn") return room;
    if (t.phase === "buy" && t.seats[t.turn]?.id === playerId) {
      const me = t.seats.find((s) => s.id === playerId);
      const space = SPACES[me.pos];
      const price = space && (space.kind === "city" || space.kind === "public") ? space.price : 99999;
      await api({ action: "act", code, playerId, command: me.cash - price >= 100 ? { type: "buy" } : { type: "pass" } }).catch(() => {});
    }
    await sleep(400);
  }
  return await pollRoom(code, playerId);
}
// God-move the current player to a space and capture the dome bubble for
// the "moves to" line. Retries the move if a bot acts first.
async function godMoveAndMeasure(code, playerId, space) {
  const name = SPACES[space]?.name ?? `space ${space}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    await waitTurnReady(code, playerId);
    try {
      await api({ action: "act", code, playerId, command: { type: "godMove", space } });
    } catch {
      await sleep(500);
      continue;
    }
    const m = await waitBubble(new RegExp(`moves to ${name}`));
    if (m.count > 0 && new RegExp(`moves to ${name}`).test(m.text ?? "")) {
      return m;
    }
    // The line was missed (bot resolved before the page polled) — resolve
    // whatever phase came up and try the move again.
    await resolveBuyIfMine(code, playerId);
  }
  throw new Error(`no "moves to ${name}" bubble seen after 4 attempts`);
}
// Screenshot pass: land on a space that is already owned, so no buy card
// opens over the board and the bubble is visible. The first landing on a
// city opens the buy card, which covers the dome bubble while it shows —
// the geometry is still asserted on the first landing above, but the shot
// needs the re-landing. The bubble may say "moves to X" (own space) or
// "paid rent on X" (rival's space); either names the space and bubbles
// from its slot.
async function godMoveAndShoot(code, playerId, space, shotPath) {
  const name = SPACES[space]?.name ?? `space ${space}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    await waitTurnReady(code, playerId);
    try {
      await api({ action: "act", code, playerId, command: { type: "godMove", space } });
    } catch {
      await sleep(500);
      continue;
    }
    const m = await waitBubble(new RegExp(name));
    if (m.count > 0 && new RegExp(name).test(m.text ?? "")) {
      await page.screenshot({ path: shotPath });
      return m;
    }
    await resolveBuyIfMine(code, playerId);
  }
  throw new Error(`no ${name} bubble seen for screenshot after 4 attempts`);
}
function near(actual, target, tol) {
  return typeof actual === "number" && Math.abs(actual - target) <= tol;
}

const ids = await newRoom(1);
check("room created (host + 1 bot)", Boolean(ids.code), JSON.stringify(ids));
await api({ action: "act", code: ids.code, playerId: ids.playerId, command: { type: "settings", ...(await pollRoom(ids.code, ids.playerId)).table.settings, god: true } });
await api({ action: "act", code: ids.code, playerId: ids.playerId, command: { type: "start" } });
const room0 = await pollRoom(ids.code, ids.playerId);
check("god mode is on", room0.table.settings.god === true);

// ---------- 1. One slot per range ----------
let m = await godMoveAndMeasure(ids.code, ids.playerId, 20); // Watford, LEFT
check("LEFT: Watford bubbles from the left slot", m.slot === "left", JSON.stringify(m));
check("LEFT: bubble centre ~30%/42% of the board", near(m.cxPct, 30, 4) && near(m.cyPct, 42, 4), `cx=${m.cxPct} cy=${m.cyPct}`);
check("LEFT: bubble tilted about -18deg", near(m.angle, -18, 3), `angle=${m.angle}`);
check("LEFT: bubble ~38% of the board wide", near(m.wPct, 38, 6), `w=${m.wPct}%`);
check("LEFT: exactly one bubble at a time", m.count === 1, `count=${m.count}`);
check("LEFT: tail toward bank on side bubble", m.tail === true, `tail=${m.tail}`);
check("LEFT: SF Pro font kept", /SF Pro/.test(m.font ?? ""), m.font ?? "");
const moverLeft = /^(\w+) moves/.exec(m.text ?? "")?.[1];
const nameLeft = (m.names ?? []).find((n) => n.text === moverLeft);
check("LEFT: mover's name in their seat colour", nameLeft?.color === (moverLeft === "Kiren" ? RED : GOLD), JSON.stringify(nameLeft));
await resolveBuyIfMine(ids.code, ids.playerId);

m = await godMoveAndMeasure(ids.code, ids.playerId, 30); // Richmond, MIDDLE
check("MIDDLE: Richmond bubbles from the middle slot", m.slot === "middle", JSON.stringify(m));
check("MIDDLE: bubble centre ~50%/26% of the board", near(m.cxPct, 50, 4) && near(m.cyPct, 26, 4), `cx=${m.cxPct} cy=${m.cyPct}`);
check("MIDDLE: bubble upright (about 0deg)", near(m.angle, 0, 3), `angle=${m.angle}`);
check("MIDDLE: bubble ~38% of the board wide", near(m.wPct, 38, 6), `w=${m.wPct}%`);
check("MIDDLE: exactly one bubble at a time", m.count === 1, `count=${m.count}`);
check("MIDDLE: tail points down to the dome", m.tail === true, `tail=${m.tail}`);
await resolveBuyIfMine(ids.code, ids.playerId);

m = await godMoveAndMeasure(ids.code, ids.playerId, 4); // Leeds, RIGHT
check("RIGHT: Leeds bubbles from the right slot", m.slot === "right", JSON.stringify(m));
check("RIGHT: bubble centre ~70%/44% of the board", near(m.cxPct, 70, 4) && near(m.cyPct, 44, 4), `cx=${m.cxPct} cy=${m.cyPct}`);
check("RIGHT: bubble tilted about +18deg", near(m.angle, 18, 3), `angle=${m.angle}`);
check("RIGHT: bubble ~38% of the board wide", near(m.wPct, 38, 6), `w=${m.wPct}%`);
check("RIGHT: exactly one bubble at a time", m.count === 1, `count=${m.count}`);
check("RIGHT: tail toward bank on side bubble", m.tail === true, `tail=${m.tail}`);
await resolveBuyIfMine(ids.code, ids.playerId);

// ---------- Screenshots: re-land on the owned spaces, no buy card ----------
// (Watford, Richmond and Leeds were all bought on the first landings above,
// so these re-landings show the bubble with the board behind it.)
let shot = await godMoveAndShoot(ids.code, ids.playerId, 20, `${OUT}/bubble-left.png`);
check("SHOT left: re-landing on Watford bubbles left", shot.slot === "left", JSON.stringify(shot));
await resolveBuyIfMine(ids.code, ids.playerId);
shot = await godMoveAndShoot(ids.code, ids.playerId, 30, `${OUT}/bubble-middle.png`);
check("SHOT middle: re-landing on Richmond bubbles middle", shot.slot === "middle", JSON.stringify(shot));
await resolveBuyIfMine(ids.code, ids.playerId);
shot = await godMoveAndShoot(ids.code, ids.playerId, 4, `${OUT}/bubble-right.png`);
check("SHOT right: re-landing on Leeds bubbles right", shot.slot === "right", JSON.stringify(shot));
await resolveBuyIfMine(ids.code, ids.playerId);

// ---------- 2. Newport is LEFT or RIGHT, never middle ----------
const moscowSlots = [];
let madridRight = 0;
for (let i = 0; i < 10; i++) {
  const mm = await godMoveAndMeasure(ids.code, ids.playerId, 12); // Newport
  moscowSlots.push(mm.slot);
  check(`NEWPORT run ${i + 1}: slot is left or right, never middle`, mm.slot === "left" || mm.slot === "right", `slot=${mm.slot} text=${mm.text}`);
  await resolveBuyIfMine(ids.code, ids.playerId);
  // Alternate with Manchester so the next "moves to Newport" line is fresh
  // (identical consecutive lines are de-duplicated by the bubble).
  const mad = await godMoveAndMeasure(ids.code, ids.playerId, 7); // Manchester, RIGHT
  if (mad.slot === "right") madridRight++;
  await resolveBuyIfMine(ids.code, ids.playerId);
}
const seenLeft = moscowSlots.includes("left");
const seenRight = moscowSlots.includes("right");
check("NEWPORT: both left and right seen across runs", seenLeft && seenRight, `slots=${moscowSlots.join(",")}`);
check("NEWPORT: never middle across runs", !moscowSlots.includes("middle"), `slots=${moscowSlots.join(",")}`);
check("MANCHESTER alternation: right slot every time", madridRight === 10, `${madridRight}/10`);

// ---------- 3. Picture announcements unchanged ----------
await waitTurnReady(ids.code, ids.playerId);
await api({ action: "act", code: ids.code, playerId: ids.playerId, command: { type: "godMove", space: 3 } }); // Hackney
let room = await pollRoom(ids.code, ids.playerId);
check("Hackney opens the buy prompt", room.table.phase === "buy", `phase=${room.table.phase}`);
// The moves-to line bubbles middle first (Hackney is space 3).
const delhiBubble = await waitBubble(/moves to Hackney/);
check("Hackney moves-to bubbles middle before the buy", delhiBubble.slot === "middle", JSON.stringify(delhiBubble));
const me = (await pollRoom(ids.code, ids.playerId)).table;
if (me.seats[me.turn]?.id === ids.playerId) {
  const mover = me.seats.find((s) => s.id === ids.playerId);
  const space = SPACES[3];
  await api({ action: "act", code: ids.code, playerId: ids.playerId, command: mover.cash - space.price >= 100 ? { type: "buy" } : { type: "pass" } });
}
// Otherwise it is Rita's turn and she buys it herself after the hold.
// Wait for the picture announcement, then inspect it while it shows.
let pic = null;
const picEnd = Date.now() + 15000;
while (Date.now() < picEnd && !pic) {
  pic = await page.evaluate(() => {
    const bank = document.querySelector('[data-testid="bank-bubble"]');
    if (!bank || !/bought Hackney/.test(bank.textContent ?? "")) return null;
    // data-testid="bank-bubble" is the text <p>; the picture <img> is its
    // sibling inside the outer .announce box — measure that whole box.
    const ann = bank.closest(".announce") ?? bank;
    const board = document.querySelector('[data-testid="board"]');
    const br = board.getBoundingClientRect();
    const r = ann.getBoundingClientRect();
    const img = ann.querySelector("img.announcer");
    const names = [...ann.querySelectorAll("span")]
      .filter((s) => s.children.length === 0 && (s.textContent ?? "").trim())
      .map((s) => ({ text: (s.textContent ?? "").trim(), color: getComputedStyle(s).color }));
    return {
      text: (bank.textContent ?? "").trim(),
      hasPicture: Boolean(img) && /announcer\//.test(img.getAttribute("src") ?? ""),
      domeCount: document.querySelectorAll('[data-testid="space-bubble"]').length,
      cxPct: +(((r.left + r.width / 2 - br.left) / br.width) * 100).toFixed(1),
      cyPct: +(((r.top + r.height / 2 - br.top) / br.height) * 100).toFixed(1),
      names,
    };
  });
  if (!pic) await sleep(150);
}
check("PICTURE: buy shows the picture announcement", Boolean(pic), pic ? JSON.stringify(pic.text) : "no bank bubble");
check("PICTURE: announcer picture still shown", pic?.hasPicture === true, JSON.stringify(pic));
check("PICTURE: no dome bubble while the picture shows", pic?.domeCount === 0, `dome=${pic?.domeCount}`);
check("PICTURE: still central on the board", pic !== null && pic.cxPct >= 35 && pic.cxPct <= 65 && pic.cyPct >= 25 && pic.cyPct <= 65, pic ? `cx=${pic.cxPct} cy=${pic.cyPct}` : "");
const buyer = /^(\w+) bought/.exec(pic?.text ?? "")?.[1];
const buyerName = (pic?.names ?? []).find((n) => n.text === buyer);
check("PICTURE: buyer name still in seat colour", buyerName?.color === (buyer === "Kiren" ? RED : GOLD), JSON.stringify(buyerName));
await page.screenshot({ path: `${OUT}/bubble-picture.png` });

check("zero page/console errors", errors.length === 0, errors.join(" | ").slice(0, 500));
await browser.close();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
