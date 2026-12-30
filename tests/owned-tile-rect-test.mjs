// Owned-city tile look (Kiren 2026-12-15): the top bar keeps its set
// colour when a property is bought; only a rectangle in the owner's
// colour, the full thickness of the bar, sits around the number, and
// the number is the current rent (updating as rent changes). Shops and
// unowned cities are unchanged. Board stays exactly 378x378 at iPhone
// width (390x844/684/660), 2 and 4 players.
// Run: npm run build, PORT=3000 npm start, then
//   node --experimental-strip-types tests/owned-tile-rect-test.mjs [shot-prefix]
import { chromium } from "playwright";
import { rentAmount, SPACES, GROUP_PALE } from "../src/shared/board.ts";

const BASE = "http://127.0.0.1:3000";
const SHOT = process.argv[2] ?? "/home/hatch/workspace/monoparty-owned-tile-after";
let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
const hexRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

async function makeGodGame(bots) {
  const id = crypto.randomUUID();
  const created = await api({ action: "create", name: "Kiren", playerId: id, bots });
  const code = created.room.code;
  await api({ action: "act", code, playerId: id, command: {
    type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500,
    sellToSurvive: false, partyChest: true, chestInstead: "fortune",
    chestGames: undefined, chat: true, god: true,
  } });
  await api({ action: "act", code, playerId: id, command: { type: "start" } });
  return { id, code };
}

async function buySpace({ id, code }, space) {
  for (let i = 0; i < 240; i++) {
    const { room } = await api({ action: "poll", code, playerId: id });
    const t = room.table;
    if (t.phase === "over") throw new Error("game over before buying");
    if (t.phase === "buy" && t.seats[t.turn]?.id === id) {
      await api({ action: "act", code, playerId: id, command: { type: "buy" } });
      const after = (await api({ action: "poll", code, playerId: id })).room;
      if (after.table.lots[space]?.owner !== id) throw new Error(`buy of space ${space} did not land`);
      return after;
    }
    if (t.phase === "turn" && t.seats[t.turn]?.id === id) {
      const me = t.seats.find((s) => s.id === id);
      if (me.pos !== space && me.jail === 0) {
        await api({ action: "act", code, playerId: id, command: { type: "godMove", space } });
      }
    }
    await sleep(250);
  }
  throw new Error(`timed out buying space ${space}`);
}

const browser = await chromium.launch();

async function openBoard(game, height) {
  const page = await browser.newPage({ viewport: { width: 390, height } });
  await page.addInitScript(({ id, roomCode }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${roomCode}`, "Kiren");
  }, { id: game.id, roomCode: game.code });
  await page.goto(`${BASE}?room=${game.code}`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  await sleep(600);
  return page;
}

const tileInfo = (page, index) => page.evaluate((idx) => {
  const el = document.querySelector(`[data-testid="space-${idx}"]`);
  if (!el) return null;
  const info = (sel) => {
    const n = el.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    const cs = getComputedStyle(n);
    return {
      text: n.textContent,
      bg: cs.backgroundColor,
      color: cs.color,
      w: Math.round(r.width * 10) / 10,
      h: Math.round(r.height * 10) / 10,
      borderBottom: parseFloat(cs.borderBottomWidth) || 0,
    };
  };
  const r = el.getBoundingClientRect();
  return {
    tileW: Math.round(r.width * 10) / 10,
    price: info(".price"),
    rect: info(".rent-rect"),
    badge: info(".rent-badge"),
    chip: info(".sqchip"),
    ownrent: info(".ownrent"),
  };
}, index);

const boardBox = async (page) => {
  const b = await page.locator('[data-testid="board"]').boundingBox();
  return b ? { w: Math.round(b.width), h: Math.round(b.height) } : null;
};

// ---- 2 players: buy Hackney, then Brixton (same green set: rent rises),
// ---- then Aldi (shop: must be unchanged).
const game = await makeGodGame(1);
await buySpace(game, 3); // Hackney, green £100, base rent £10
let live = (await api({ action: "poll", code: game.code, playerId: game.id })).room;
const rentOne = rentAmount(live.table, 3);
let page = await openBoard(game, 844);
let delhi = await tileInfo(page, 3);
const ownerHue = () => {
  const owner = live.table.seats.find((s) => s.id === live.table.lots[3]?.owner);
  return owner ? hexRgb(owner.hue) : null;
};
check("owned city top bar is pale green tint", delhi?.price?.bg === hexRgb(GROUP_PALE.green), JSON.stringify(delhi?.price));
check("owned city bar is NOT the owner's colour", delhi?.price?.bg !== ownerHue(), `band=${delhi?.price?.bg} owner=${ownerHue()}`);
check("owner-colour rectangle sits around the rent", delhi?.rect?.bg === ownerHue() && delhi?.rect?.text === `£${rentOne}`, JSON.stringify(delhi?.rect));
check("rectangle is the full thickness of the bar", !!delhi?.rect && !!delhi?.price && Math.abs(delhi.rect.h - (delhi.price.h - delhi.price.borderBottom)) <= 0.6, `rectH=${delhi?.rect?.h} bandH=${delhi?.price?.h} border=${delhi?.price?.borderBottom}`);
check("rent band runs full width, flush to both sides (no pale notches)", !!delhi?.rect && !!delhi?.price && Math.abs(delhi.rect.w - delhi.price.w) <= 0.6 && Math.abs(delhi.price.w - (delhi.tileW - 4)) <= 0.6, `rectW=${delhi?.rect?.w} bandW=${delhi?.price?.w} tileW=${delhi?.tileW}`);
check("no old rent pill on the owned city", delhi?.badge === null, JSON.stringify(delhi?.badge));
await page.screenshot({ path: `${SHOT}-2p-390x844.png` });
await page.locator('[data-testid="board"]').screenshot({ path: `${SHOT}-board.png` });

// Unowned city unchanged: set-colour band, purchase price in white, no rect.
const unowned = SPACES.findIndex((s, i) => s.kind === "city" && !live.table.lots[i]?.owner);
if (unowned >= 0) {
  const space = SPACES[unowned];
  const t = await tileInfo(page, unowned);
  check(`unowned city unchanged (${space.name}: set band + price in white, no rectangle)`,
    t?.price?.bg === hexRgb(GROUP_PALE[space.group]) && t?.price?.text === `£${space.price}` && t?.price?.color === "rgb(28, 20, 36)" && t?.rect === null,
    JSON.stringify(t));
} else {
  check("an unowned city exists to check", false, "bot bought every city");
}
await page.close();

// Rent updates: completing the green set doubles Hackney's base rent.
await buySpace(game, 1); // Brixton, green
live = (await api({ action: "poll", code: game.code, playerId: game.id })).room;
const rentSet = rentAmount(live.table, 3);
check("rent rose when the set completed (logic)", rentSet > rentOne, `before=${rentOne} after=${rentSet}`);
page = await openBoard(game, 844);
delhi = await tileInfo(page, 3);
check("rectangle number updated to the new rent", delhi?.rect?.text === `£${rentSet}`, `rect=${JSON.stringify(delhi?.rect)} expected £${rentSet}`);
check("bar still pale tint after rent rise", delhi?.price?.bg === hexRgb(GROUP_PALE.green), delhi?.price?.bg);
await page.close();

// Shop: owner-colour rent rectangle at top, no colour square.
// Pick whichever shop the bot hasn't already bought.
live = (await api({ action: "poll", code: game.code, playerId: game.id })).room;
const shopIndex = SPACES.findIndex((s, i) => s.kind === "public" && !live.table.lots[i]?.owner);
if (shopIndex < 0) throw new Error("bot bought every shop");
await buySpace(game, shopIndex);
live = (await api({ action: "poll", code: game.code, playerId: game.id })).room;
page = await openBoard(game, 844);
const aldi = await tileInfo(page, shopIndex);
const aldiOwner = live.table.seats.find((s) => s.id === live.table.lots[shopIndex]?.owner);
check(`owned shop (${SPACES[shopIndex].name}: owner-colour rent rectangle at top, no colour square)`,
  !!aldiOwner && aldi?.chip === null && aldi?.rect?.bg === hexRgb(aldiOwner.hue) && aldi?.rect?.text === `£${rentAmount(live.table, shopIndex)}`,
  JSON.stringify(aldi));

// Board exactly 378x378 at real iPhone heights, 2 players.
for (const height of [844, 684, 660]) {
  await page.setViewportSize({ width: 390, height });
  await sleep(400);
  const b = await boardBox(page);
  check(`board 378x378 at 390x${height} (2 players)`, b?.w === 378 && b?.h === 378, JSON.stringify(b));
}
await sleep(1500);
await page.locator('[data-testid="board"]').screenshot({ path: `${SHOT}-board-final.png` });
await page.close();

// ---- 4 players: board size + owned tile at iPhone heights.
const game4 = await makeGodGame(3);
await buySpace(game4, 3);
const live4 = (await api({ action: "poll", code: game4.code, playerId: game4.id })).room;
const page4 = await openBoard(game4, 844);
const delhi4 = await tileInfo(page4, 3);
const owner4 = live4.table.seats.find((s) => s.id === live4.table.lots[3]?.owner);
check("4 players: owned city pale bar, owner-colour rectangle with rent",
  delhi4?.price?.bg === hexRgb(GROUP_PALE.green) && !!owner4 && delhi4?.rect?.bg === hexRgb(owner4.hue) && delhi4?.rect?.text === `£${rentAmount(live4.table, 3)}`,
  JSON.stringify(delhi4));
await page4.screenshot({ path: `${SHOT}-4p-390x844.png` });
for (const height of [844, 684, 660]) {
  await page4.setViewportSize({ width: 390, height });
  await sleep(400);
  const b = await boardBox(page4);
  check(`board 378x378 at 390x${height} (4 players)`, b?.w === 378 && b?.h === 378, JSON.stringify(b));
}
await page4.close();

await browser.close();
console.log(`\nowned-tile-rect: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
