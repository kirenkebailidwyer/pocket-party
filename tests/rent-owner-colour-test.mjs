// Rent rectangle in owner's player colour (Kiren 2026-12-30), same size.
// Stages all 6 player colours on cities + shops, phone + TV.
// Server on :3100, fresh build.
import { chromium } from "playwright";
import { COUNTER_COLORS, counterInk, rentAmount } from "../src/shared/board.ts";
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
const SETTINGS = { goal: 5000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chat: true, god: false, spinCash: true };

// city + shop per colour index
const CITY = [1, 4, 9, 12, 17, 25]; // Brixton Leeds Newcastle Newport Birmingham Glasgow
const SHOP = [5, 13, 21, 29, 5, 13]; // Aldi Tesco Waitrose M&S (reuse for purple/orange check via city)
function stage(base) {
  const room = JSON.parse(JSON.stringify(base));
  const t = room.table;
  t.phase = "turn"; t.turn = 0; t.rev = (t.rev ?? 0) + 1000;
  // six seats, one per counter colour
  const proto = t.seats[0];
  t.seats = COUNTER_COLORS.map((c, i) => ({ ...JSON.parse(JSON.stringify(proto)), id: `seat-${c.id}`, name: c.label, hue: c.hue, pos: 0, cash: 1000, out: false }));
  CITY.forEach((space, i) => { t.lots[space].owner = `seat-${COUNTER_COLORS[i].id}`; });
  [5, 13, 21, 29].forEach((space, i) => { t.lots[space].owner = `seat-${COUNTER_COLORS[i].id}`; });
  // green set complete for seat-green? Brixton is red-owned here; give Hackney to red too -> rent doubles
  t.lots[3].owner = "seat-red";
  t.log = ["Red goes first."]; t.logAt = Date.now() - 60000; t.logSpace = 0;
  room.__table = t;
  return room;
}
async function makeRoom(tv) {
  const screen = crypto.randomUUID(), p1 = crypto.randomUUID(), p2 = crypto.randomUUID();
  const created = tv ? await api({ action: "create", tv: true, playerId: screen }) : await api({ action: "create", playerId: p1, name: "Kiren" });
  const code = created.room.code;
  if (tv) { await api({ action: "join", code, name: "Kiren", playerId: p1 }); await api({ action: "join", code, name: "Sofia", playerId: p2 }); }
  else await api({ action: "join", code, name: "Sofia", playerId: p2 });
  await api({ action: "act", code, playerId: tv ? screen : p1, command: { type: "settings", ...SETTINGS } });
  await api({ action: "act", code, playerId: tv ? screen : p1, command: { type: "start" } });
  const base = (await api({ action: "poll", code, playerId: tv ? screen : p1 })).room;
  return { code, id: tv ? screen : p1, base };
}
const browser = await chromium.launch();
async function open(viewport, room, tv) {
  const staged = stage(room.base);
  const page = await browser.newPage({ viewport });
  await page.addInitScript(({ id, code, tv }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${code}`, tv ? "TV" : "Kiren");
    if (tv) sessionStorage.setItem(`pp-tv-${code}`, "1");
  }, { id: room.id, code: room.code, tv });
  await page.route("**/api/rooms", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ room: staged, serverNow: Date.now() }) });
  });
  await page.goto(`${BASE}?room=${room.code}`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  await sleep(800);
  return { page, staged };
}
const tile = (page, i) => page.evaluate((idx) => {
  const el = document.querySelector(`[data-testid="space-${idx}"]`);
  const rect = el?.querySelector(".rent-rect");
  const price = el?.querySelector(".price");
  const info = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
    return { text: n.textContent, bg: cs.backgroundColor, color: cs.color, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, font: parseFloat(cs.fontSize) }; };
  const b = document.querySelector('[data-testid="board"]').getBoundingClientRect();
  return { board: [Math.round(b.width), Math.round(b.height)], rect: info(rect), price: info(price) };
}, i);

const phoneRoom = await makeRoom(false);
const { page: phone, staged } = await open({ width: 390, height: 844 }, phoneRoom, false);
for (let i = 0; i < 6; i++) {
  const c = COUNTER_COLORS[i];
  const t = await tile(phone, CITY[i]);
  check(`phone city rent ${c.label} owner colour + ink`, t.rect?.bg === hexRgb(c.hue) && t.rect?.color === hexRgb(counterInk(c.hue)) && t.rect?.text === `£${rentAmount(staged.table, CITY[i])}`, JSON.stringify(t));
  check(`phone city rent ${c.label} full bar thickness, 7px text`, Math.abs(t.rect.h - t.price.h) <= 0.6 && t.rect.font === 7, JSON.stringify(t));
}
for (let i = 0; i < 4; i++) {
  const c = COUNTER_COLORS[i];
  const t = await tile(phone, SHOP[i]);
  check(`phone shop rent ${c.label} owner colour + ink`, t.rect?.bg === hexRgb(c.hue) && t.rect?.color === hexRgb(counterInk(c.hue)) && t.rect?.text === `£${rentAmount(staged.table, SHOP[i])}`, JSON.stringify(t));
}
// rent update: Hackney (3) red-owned with Brixton -> set rent shown
const delhi = await tile(phone, 3);
check("rent updates with set (Hackney doubled, red rect)", delhi.rect?.bg === hexRgb("#e53935") && delhi.rect?.text === `£${rentAmount(staged.table, 3)}` && rentAmount(staged.table, 3) > 10, JSON.stringify(delhi));
// unowned unchanged: Liverpool (6) no rect
const gren = await tile(phone, 6);
check("unowned city no rent rectangle", gren.rect === null && gren.price?.text === "£150", JSON.stringify(gren));
for (const height of [844, 684, 660]) {
  await phone.setViewportSize({ width: 390, height }); await sleep(350);
  const b = await phone.locator('[data-testid="board"]').boundingBox();
  check(`board 378x378 at 390x${height}`, Math.round(b.width) === 378 && Math.round(b.height) === 378, JSON.stringify(b));
}
await phone.setViewportSize({ width: 390, height: 844 }); await sleep(500);
await phone.locator('[data-testid="board"]').screenshot({ path: "/home/hatch/workspace/monoparty-rent-owner-colour-board.png" });
await phone.close();

const tvRoom = await makeRoom(true);
const { page: tv } = await open({ width: 1280, height: 720 }, tvRoom, true);
const tvCity = await tile(tv, CITY[3]); // Newport, blue owner
check("TV city rent blue owner colour, white ink", tvCity.rect?.bg === hexRgb("#1a73e8") && tvCity.rect?.color === "rgb(255, 255, 255)", JSON.stringify(tvCity));
check("TV board square 662", Math.abs(tvCity.board[0] - 662) <= 3 && Math.abs(tvCity.board[1] - 662) <= 3, JSON.stringify(tvCity.board));
const tvShop = await tile(tv, SHOP[1]); // Tesco, yellow owner
check("TV shop rent yellow owner colour, dark ink", tvShop.rect?.bg === hexRgb("#f5c400") && tvShop.rect?.color === "rgb(28, 20, 36)", JSON.stringify(tvShop));
await tv.screenshot({ path: "/home/hatch/workspace/monoparty-rent-owner-colour-tv.png" });
await tv.close();
await browser.close();
console.log(`\nrent-owner-colour: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
