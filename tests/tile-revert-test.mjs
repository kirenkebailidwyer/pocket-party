// Tile style revert (Kiren 2026-12-22, his screenshot): city tiles =
// pale tint of set colour on top, price in dark text, set colour body,
// white capital name. Shops = cream tile, own-colour icon, dark name.
// Owned city/shop: current rent in an OWNER-COLOUR rectangle, full thickness of
// the top bar. Board 378x378 phone, square on TV.
// Run: npm run build, PORT=3100 npm start, then
//   node --experimental-strip-types tests/tile-revert-test.mjs
import { chromium } from "playwright";
import { rentAmount, SPACES, GROUP_INK, GROUP_PALE } from "../src/shared/board.ts";
const BASE = "http://127.0.0.1:3100";
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}
const hexRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`; };
const ownerRgb = (live, space) => { const o = live.table.seats.find((x) => x.id === live.table.lots[space]?.owner); return o ? hexRgb(o.hue) : null; };
const DARK = "rgb(28, 20, 36)";
async function makeGodGame(bots) {
  const id = crypto.randomUUID();
  const created = await api({ action: "create", name: "Kiren", playerId: id, bots });
  const code = created.room.code;
  if (bots === 0) await api({ action: "join", code, name: "Sofia", playerId: crypto.randomUUID() });
  await api({ action: "act", code, playerId: id, command: { type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chat: true, god: true } });
  await api({ action: "act", code, playerId: id, command: { type: "start" } });
  return { id, code };
}
async function buySpace({ id, code }, space) {
  for (let i = 0; i < 240; i++) {
    const { room } = await api({ action: "poll", code, playerId: id });
    const t = room.table;
    if (t.phase === "buy" && t.seats[t.turn]?.id === id) {
      await api({ action: "act", code, playerId: id, command: { type: "buy" } });
      const after = (await api({ action: "poll", code, playerId: id })).room;
      if (after.table.lots[space]?.owner !== id) throw new Error(`buy ${space} did not land`);
      return after;
    }
    if (t.phase === "turn" && t.seats[t.turn]?.id === id) {
      const me = t.seats.find((s) => s.id === id);
      if (me.pos !== space && me.jail === 0) await api({ action: "act", code, playerId: id, command: { type: "godMove", space } });
    }
    // Second human (bots=0): pass buys, god-move to Start on their turn.
    if (t.phase === "buy" && t.seats[t.turn]?.id !== id) await api({ action: "act", code, playerId: t.seats[t.turn].id, command: { type: "pass" } }).catch(() => {});
    if (t.phase === "turn" && t.seats[t.turn]?.id !== id) await api({ action: "act", code, playerId: t.seats[t.turn].id, command: { type: "godMove", space: 0 } }).catch(() => {});
    await sleep(250);
  }
  throw new Error(`timed out buying ${space}`);
}
const browser = await chromium.launch();
async function openBoard(game, height) {
  const page = await browser.newPage({ viewport: { width: 390, height } });
  await page.addInitScript(({ id, roomCode }) => { sessionStorage.setItem("pp-player", id); sessionStorage.setItem(`pp-room-${roomCode}`, "Kiren"); }, { id: game.id, roomCode: game.code });
  await page.goto(`${BASE}?room=${game.code}`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  await sleep(600);
  return page;
}
// page.evaluate can't see SPACES; inject indexes instead
const allTiles = (page) => page.evaluate((count) => Array.from({ length: count }, (_, i) => {
  const el = document.querySelector(`[data-testid="space-${i}"]`);
  if (!el) return null;
  const info = (sel) => { const n = el.querySelector(sel); if (!n) return null; const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
    return { text: n.textContent, bg: cs.backgroundColor, color: cs.color, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, transform: cs.textTransform }; };
  const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
  const svg = el.querySelector("svg");
  return { bg: cs.backgroundColor, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, price: info(".price"), rect: info(".rent-rect"), title: info(".title"), shopname: info(".shopname"), chip: info(".sqchip"), svgFills: svg ? [...svg.querySelectorAll("path")].map((p) => p.getAttribute("fill")) : null };
}), SPACES.length);

const game = await makeGodGame(0);
let page = await openBoard(game, 844);
let all = await allTiles(page);
// Every unowned city: set-colour body, pale top bar, dark price, white caps name
let cityBad = [];
SPACES.forEach((s, i) => { if (s.kind !== "city") return; const t = all[i];
  if (!(t.bg === hexRgb(GROUP_INK[s.group]) && t.price?.bg === hexRgb(GROUP_PALE[s.group]) && t.price?.text === `£${s.price}` && t.price?.color === DARK && t.title?.color === "rgb(255, 255, 255)" && t.title?.text.toUpperCase() === s.name.toUpperCase() && !t.rect)) cityBad.push(`${s.name}:${JSON.stringify(t)}`); });
check("all cities screenshot style (colour body, pale top, dark price, white name)", cityBad.length === 0, cityBad.join(" | "));
// Shops cream, own-colour icon, dark title-case name, no colour square
const shopFills = { Aldi: "#f5c400", Tesco: "#1a73e8", Waitrose: "#b6e23a", "M&S": "#1b6b3a" };
let shopBad = [];
SPACES.forEach((s, i) => { if (s.kind !== "public") return; const t = all[i];
  if (!(t.bg === "rgb(255, 246, 221)" && t.shopname?.text === s.name && t.shopname?.color === DARK && t.shopname?.transform === "none" && !t.chip && t.svgFills?.includes(shopFills[s.name]))) shopBad.push(`${s.name}:${JSON.stringify(t)}`); });
check("all 4 shops cream, own-colour icon, dark name, no square", shopBad.length === 0, shopBad.join(" | "));
await page.screenshot({ path: "/home/hatch/workspace/monoparty-tile-revert-phone.png" });
await page.locator('[data-testid="board"]').screenshot({ path: "/home/hatch/workspace/monoparty-tile-revert-board.png" });
await page.close();

// Owned city owner-colour rent + update on set completion (buy both before
// opening the page so the bot cannot take Brixton in between)
await buySpace(game, 3); // Hackney
let live = (await api({ action: "poll", code: game.code, playerId: game.id })).room;
const rentOne = rentAmount(live.table, 3);
await buySpace(game, 1); // Brixton completes green
live = (await api({ action: "poll", code: game.code, playerId: game.id })).room;
const rentSet = rentAmount(live.table, 3);
page = await openBoard(game, 844);
all = await allTiles(page);
check("owned city rent in owner-colour rectangle", all[3].rect?.bg === ownerRgb(live, 3) && all[3].rect?.text === `£${rentSet}`, JSON.stringify(all[3]));
check("owner rent band full thickness and full width of top bar, flush sides", Math.abs(all[3].rect.h - all[3].price.h) <= 0.6 && Math.abs(all[3].rect.w - all[3].price.w) <= 0.6 && Math.abs(all[3].price.w - (all[3].w - 4)) <= 0.6, JSON.stringify(all[3]));
check("owned city body still set colour, bar still pale", all[3].bg === hexRgb(GROUP_INK.green) && all[3].price.bg === hexRgb(GROUP_PALE.green), JSON.stringify(all[3]));
check("owner rent updates when set completed", rentSet > rentOne && all[3].rect?.text === `£${rentSet}`, `${rentOne}->${rentSet}`);
await page.close();

// Owned shop owner-colour rent at top, cream/icon/name stay
live = (await api({ action: "poll", code: game.code, playerId: game.id })).room;
const shopIndex = SPACES.findIndex((s, i) => s.kind === "public" && !live.table.lots[i]?.owner);
await buySpace(game, shopIndex);
live = (await api({ action: "poll", code: game.code, playerId: game.id })).room;
page = await openBoard(game, 844);
all = await allTiles(page);
const shop = all[shopIndex];
check(`owned shop (${SPACES[shopIndex].name}) owner-colour rent rectangle at top`, shop.rect?.bg === ownerRgb(live, shopIndex) && shop.rect?.text === `£${rentAmount(live.table, shopIndex)}` && Math.abs(shop.rect.h - shop.price.h) <= 0.6, JSON.stringify(shop));
check("owned shop stays cream with own-colour icon and name", shop.bg === "rgb(255, 246, 221)" && shop.shopname?.text === SPACES[shopIndex].name && shop.svgFills?.includes(shopFills[SPACES[shopIndex].name]) && !shop.chip, JSON.stringify(shop));
for (const height of [844, 684, 660]) {
  await page.setViewportSize({ width: 390, height }); await sleep(400);
  const b = await page.locator('[data-testid="board"]').boundingBox();
  check(`board 378x378 at 390x${height} (2p)`, Math.round(b.width) === 378 && Math.round(b.height) === 378, JSON.stringify(b));
}
await page.setViewportSize({ width: 390, height: 844 }); await sleep(3500);
await page.locator('[data-testid="board"]').screenshot({ path: "/home/hatch/workspace/monoparty-tile-revert-owned-board.png" });
// close-up: Hackney (3) + owned shop region via board clip scaled
const board = await page.locator('[data-testid="board"]').boundingBox();
await page.screenshot({ path: "/home/hatch/workspace/monoparty-tile-revert-closeup.png", clip: { x: board.x, y: board.y + board.height * 0.45, width: board.width * 0.42, height: board.height * 0.55 } });
await page.close();

// 4 players board
const game4 = await makeGodGame(3);
await buySpace(game4, 31); // Chelsea red £450
const live4 = (await api({ action: "poll", code: game4.code, playerId: game4.id })).room;
const page4 = await openBoard(game4, 844);
const all4 = await allTiles(page4);
check("4p owned Chelsea owner-colour rent, red body, pale top", all4[31].rect?.bg === ownerRgb(live4, 31) && all4[31].bg === hexRgb(GROUP_INK.red) && all4[31].price.bg === hexRgb(GROUP_PALE.red), JSON.stringify(all4[31]));
for (const height of [844, 684, 660]) {
  await page4.setViewportSize({ width: 390, height }); await sleep(400);
  const b = await page4.locator('[data-testid="board"]').boundingBox();
  check(`board 378x378 at 390x${height} (4p)`, Math.round(b.width) === 378 && Math.round(b.height) === 378, JSON.stringify(b));
}
await page4.close();

// TV board square + tile style
const SCREEN = crypto.randomUUID(), P1 = crypto.randomUUID(), P2 = crypto.randomUUID();
const created = await api({ action: "create", playerId: SCREEN, tv: true });
const code = created.room.code;
await api({ action: "join", code, name: "Kiren", playerId: P1 });
await api({ action: "join", code, name: "Sofia", playerId: P2 });
await api({ action: "act", code, playerId: SCREEN, command: { type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chat: true, god: true, twoDice: false } });
await api({ action: "act", code, playerId: SCREEN, command: { type: "start" } });
await sleep(500);
const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await tv.goto(BASE, { waitUntil: "domcontentloaded" });
await tv.evaluate(([c, i]) => { sessionStorage.setItem("pp-player", i); sessionStorage.setItem(`pp-room-${c}`, "TV"); sessionStorage.setItem(`pp-tv-${c}`, "1"); }, [code, SCREEN]);
await tv.goto(`${BASE}/?room=${code}`, { waitUntil: "networkidle" });
await tv.locator('[data-testid="tv-c"]').waitFor({ timeout: 8000 });
await sleep(900);
let b = await tv.locator('[data-testid="board"]').boundingBox();
check("TV 720p board square 662", Math.abs(b.width - 662) <= 3 && Math.abs(b.height - 662) <= 3, JSON.stringify(b));
const tvAll = await allTiles(tv);
check("TV Newcastle pink body pale top £170 dark", tvAll[9].bg === hexRgb(GROUP_INK.pink) && tvAll[9].price.bg === hexRgb(GROUP_PALE.pink) && tvAll[9].price.text === "£170" && tvAll[9].price.color === DARK, JSON.stringify(tvAll[9]));
check("TV Tesco cream own-colour icon", tvAll[13].bg === "rgb(255, 246, 221)" && tvAll[13].shopname?.text === "Tesco" && tvAll[13].svgFills?.includes("#1a73e8"), JSON.stringify(tvAll[13]));
await tv.screenshot({ path: "/home/hatch/workspace/monoparty-tile-revert-tv.png" });
await tv.setViewportSize({ width: 1920, height: 1080 }); await sleep(700);
b = await tv.locator('[data-testid="board"]').boundingBox();
check("TV 1080p board square 994", Math.abs(b.width - 994) <= 4 && Math.abs(b.height - 994) <= 4, JSON.stringify(b));
await tv.close();
await browser.close();
console.log(`\ntile-revert: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
