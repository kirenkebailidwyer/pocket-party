// Full-width top band + jail announcer pictures (Kiren 2026-12-30).
// Band: pale price / owner-colour rent / owned-shop rent run edge to
// edge flush with the tile sides, same height and text size, phone + TV.
// Jail: sad behind bars (04) for jail lines, happy bending bars (05)
// for getting out by paying, card, or serving the time; both preloaded.
// Run: npm run build, PORT=3100 npm start, then
//   node --experimental-strip-types tests/topband-jail-test.mjs
import { chromium } from "playwright";
import { emptyTable, addSeat, apply } from "../src/shared/board.ts";

let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "http://127.0.0.1:3100";
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}
const SETTINGS = { goal: 5000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chat: true, god: false, spinCash: true };

// Time served frees the player with the broke-out line (logic).
{
  const t = emptyTable("a", "Kiren", 1_700_000_000_000);
  addSeat(t, "b", "Sofia", 1_700_000_000_000);
  t.phase = "turn"; t.turn = 1; t.settings.goal = 99999;
  t.seats.forEach((s) => { s.cash = 5000; });
  t.seats[0].jail = 1; t.seats[0].justJailed = false; t.seats[0].pos = 16;
  t.seats[1].pos = 0;
  apply(t, "b", { type: "roll" }, 1_700_000_001_000, () => 0, () => 1); // Sofia to Brixton
  if (t.phase === "buy") apply(t, "b", { type: "pass" }, 1_700_000_002_000, () => 0);
  check("time served: jail reaches 0 with broke-out line",
    t.seats[0].jail === 0 && t.log.some((l) => l === "Kiren is out of jail — time served."),
    `jail=${t.seats[0].jail} log=${t.log.join(" | ")}`);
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
function stage(base, log) {
  const room = JSON.parse(JSON.stringify(base));
  const t = room.table;
  t.phase = "turn"; t.turn = 0; t.rev = (t.rev ?? 0) + 1000;
  t.lots[1].owner = t.seats[0].id;   // Brixton owned (city rent band)
  t.lots[5].owner = t.seats[1].id;   // Aldi owned (shop rent band)
  t.lots[9].owner = t.seats[0].id;   // Newcastle owned
  t.log = [log]; t.logAt = Date.now(); t.logSpace = 0;
  return room;
}
const browser = await chromium.launch();
async function open(viewport, room, tv, log, requests) {
  const staged = stage(room.base, log);
  const page = await browser.newPage({ viewport });
  if (requests) page.on("request", (r) => { if (/announcer\/0[45]\.webp/.test(r.url())) requests.push(r.url()); });
  await page.addInitScript(({ id, code, tv }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${code}`, tv ? "TV" : "Kiren");
    if (tv) sessionStorage.setItem(`pp-tv-${code}`, "1");
    localStorage.setItem("pp-music", "0");
  }, { id: room.id, code: room.code, tv });
  await page.route("**/api/rooms", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ room: staged, serverNow: Date.now() }) });
  });
  await page.goto(`${BASE}?room=${room.code}`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  await sleep(700);
  return page;
}
const bandGeom = (page) => page.evaluate(() => {
  const out = {};
  for (const i of [1, 3, 5, 6, 10]) {
    const el = document.querySelector(`[data-testid="space-${i}"]`);
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const border = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    const info = (sel) => {
      const n = el.querySelector(sel);
      if (!n) return null;
      const b = n.getBoundingClientRect();
      return { left: b.left, right: b.right, w: b.width, h: b.height, font: parseFloat(getComputedStyle(n).fontSize), text: n.textContent };
    };
    out[i] = { tileLeft: r.left, tileRight: r.right, tileW: r.width, innerW: r.width - border, price: info(".price"), rent: info(".rent-rect") };
  }
  const board = document.querySelector('[data-testid="board"]').getBoundingClientRect();
  out.board = [board.width, board.height];
  return out;
});
function checkBands(label, g) {
  for (const i of [1, 3, 5, 6, 10]) {
    const t = g[i];
    check(`${label} space ${i} band full width flush sides`,
      !!t.price && Math.abs(t.price.w - t.innerW) <= 0.6 &&
      Math.abs(t.price.left - (t.tileLeft + (t.tileW - t.innerW) / 2)) <= 0.6 &&
      Math.abs(t.price.right - (t.tileRight - (t.tileW - t.innerW) / 2)) <= 0.6,
      JSON.stringify(t));
  }
  for (const i of [1, 5]) {
    const t = g[i];
    check(`${label} space ${i} owned rent band = band width/height/text`,
      !!t.rent && Math.abs(t.rent.w - t.price.w) <= 0.6 &&
      Math.abs(t.rent.h - g[3].price.h) <= 0.6 &&
      Math.abs(t.rent.font - g[3].price.font) <= 0.1,
      JSON.stringify({ rent: t.rent, unowned: g[3].price }));
  }
  check(`${label} owned/unowned band heights equal`,
    Math.abs(g[1].price.h - g[3].price.h) <= 0.6 && Math.abs(g[5].price.h - g[3].price.h) <= 0.6,
    JSON.stringify([g[1].price.h, g[3].price.h, g[5].price.h]));
}

// Phone: geometry + preload + jail lines.
const phoneRoom = await makeRoom(false);
const requests = [];
let page = await open({ width: 390, height: 844 }, phoneRoom, false, "Kiren goes first.", requests);
check("jail announcer pictures preloaded (04 + 05)",
  requests.some((u) => u.includes("/announcer/04.webp")) && requests.some((u) => u.includes("/announcer/05.webp")),
  requests.join(","));
checkBands("phone", await bandGeom(page));
const board = await page.locator('[data-testid="board"]').boundingBox();
check("phone board still 378x378", Math.round(board.width) === 378 && Math.round(board.height) === 378, JSON.stringify(board));
await page.locator('[data-testid="board"]').screenshot({ path: "/home/hatch/workspace/monoparty-topband-after-phone-board.png" });
await page.close();

const JAIL_LINES = [
  ["Kiren stays in jail.", "04"],
  ["Kiren is in jail (2 turns left)", "04"],
  ["Kiren rolled three doubles in a row — off to Jail!", "04"],
  ["Kiren pays £150 to get out of jail.", "05"],
  ["Kiren uses a Get Out of Jail card — no cost.", "05"],
  ["Kiren is out of jail — time served.", "05"],
];
for (const [line, art] of JAIL_LINES) {
  page = await open({ width: 390, height: 844 }, phoneRoom, false, line);
  const src = await page.evaluate(() => document.querySelector(".announcer")?.getAttribute("src") ?? null);
  check(`phone jail line -> ${art}: ${line}`, src === `/announcer/${art}.webp`, `src=${src}`);
  if (line.includes("stays in jail")) await page.screenshot({ path: "/home/hatch/workspace/monoparty-jail-sad-phone.png" });
  if (line.includes("time served")) await page.screenshot({ path: "/home/hatch/workspace/monoparty-jail-happy-phone.png" });
  await page.close();
}

// TV: geometry + sad/happy screenshots.
const tvRoom = await makeRoom(true);
page = await open({ width: 1280, height: 720 }, tvRoom, true, "Kiren stays in jail.");
checkBands("TV", await bandGeom(page));
let src = await page.evaluate(() => document.querySelector(".announcer")?.getAttribute("src") ?? null);
check("TV sad jail announcer", src === "/announcer/04.webp", `src=${src}`);
await page.screenshot({ path: "/home/hatch/workspace/monoparty-jail-sad-tv.png" });
await page.close();
page = await open({ width: 1280, height: 720 }, tvRoom, true, "Kiren pays £150 to get out of jail.");
src = await page.evaluate(() => document.querySelector(".announcer")?.getAttribute("src") ?? null);
check("TV happy broke-out announcer", src === "/announcer/05.webp", `src=${src}`);
await page.screenshot({ path: "/home/hatch/workspace/monoparty-jail-happy-tv.png" });
await page.close();

await browser.close();
console.log(`\ntopband-jail: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
