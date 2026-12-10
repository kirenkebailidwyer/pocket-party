// Bot-hold UI test (items 1+2 batch) — Playwright against the local server.
// Run: PORT=3000 npm start, then node tests/bot-hold-ui-test.mjs
// Proves at iPhone width (390px):
//  1.1 a picture announcement names the player in their own colour
//      ("Kiren bought Delhi" — Kiren in red, bold)
//  1.2 the yellow seat stays readable ("Rita bought Bangkok" — Rita in
//      darkened gold #b8860b, not the near-invisible #f5c400)
//  1.3 two named players each get their own colour ("Kiren and Rita
//      trade and each collect £50." — red + darkened gold)
//  2.6 in a live room, a dome announcement is visibly shown for its full
//      duration before the bot moves on ("Rita moves to Bangkok." holds
//      her buy for the full 2500ms; the dome bubble is screenshotted
//      while showing). The chest line gets the same hold server-side
//      (bot Ready gap >= 2000ms) — it never renders as a bubble because
//      ChestPlay replaces the board during chest phase (pre-existing).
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
const RED = "rgb(229, 57, 53)"; // #e53935
const GOLD = "rgb(184, 134, 11)"; // #b8860b, darkened yellow
const INK = "rgb(20, 20, 20)"; // #141414

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });

async function newRoom(bots) {
  // Clear the previous room's session keys first: two rooms in one test
  // would otherwise leave keys[0] pointing at the old room.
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
async function waitFor(pred, timeoutMs, stepMs = 200) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    last = await pred();
    if (last) return last;
    await sleep(stepMs);
  }
  return last;
}
// Leaf spans inside the picture announcement, with computed colour/weight.
async function announceNames() {
  return await page.evaluate(() => {
    const out = [];
    document.querySelectorAll(".announce span").forEach((el) => {
      if (el.children.length === 0) {
        const text = (el.textContent ?? "").trim();
        if (!text) return;
        const cs = getComputedStyle(el);
        out.push({ text, color: cs.color, weight: cs.fontWeight });
      }
    });
    return out;
  });
}
async function waitBubbleText(regex, timeoutMs = 8000) {
  return await waitFor(async () => {
    const text = (await page.locator('[data-testid="bank-bubble"], [data-testid="space-bubble"]').allTextContents()).join(" | ");
    return regex.test(text) ? text : null;
  }, timeoutMs);
}

// ---------- Room 1: name colours in picture announcements ----------
// Host Kiren (red) + bot Rita (yellow). God mode drives both seats.
const room1 = await newRoom(1);
check("room 1 created (host + 1 bot)", Boolean(room1.code), JSON.stringify(room1));
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "settings", ...(await pollRoom(room1.code, room1.playerId)).table.settings, god: true } });
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "start" } });

// 1.1 Host buys Delhi: "Kiren bought Delhi for £100."
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "godMove", space: 3 } });
let room = await pollRoom(room1.code, room1.playerId);
check("godMove to Delhi opens the buy prompt", room.table.phase === "buy", `phase=${room.table.phase}`);
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "buy" } });
let bubble = await waitBubbleText(/bought Delhi/);
check("picture announcement shows the buy", Boolean(bubble), bubble ?? "no bubble");
let names = await announceNames();
const kiren = names.find((n) => n.text === "Kiren");
check("host name renders in the host colour (red)", kiren?.color === RED, JSON.stringify(kiren));
check("host name is bold", kiren?.weight === "700", JSON.stringify(kiren));
await sleep(500);
await page.screenshot({ path: `${OUT}/bot-hold-picture-kiren-buys.png` });

// 1.2 Rita's turn: godMove her to Bangkok; the bot buys it itself — but
// only after the dome line ("Rita moves to Bangkok.") has had its full
// 2500ms. Tight 100ms poll: when does the moves-to line first appear, and
// when does the buy line first appear? The gap must cover the hold
// (pre-fix the bot bought after ~1100ms, overwriting the dome line).
await waitFor(async () => {
  room = await pollRoom(room1.code, room1.playerId);
  return room.table.turn === 1 && room.table.phase === "turn" ? true : null;
}, 15000);
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "godMove", space: 4 } });
room = await pollRoom(room1.code, room1.playerId);
check("godMove puts Rita on Bangkok in the buy phase", room.table.phase === "buy" && room.table.seats[1]?.pos === 4, `phase=${room.table.phase} pos=${room.table.seats[1]?.pos}`);
let tMove = null;
let tBuy = null;
let domeShot = false;
const buyLoopEnd = Date.now() + 20000;
while (Date.now() < buyLoopEnd && tBuy === null) {
  room = await pollRoom(room1.code, room1.playerId);
  if (tMove === null && room.table.log[0] === "Rita moves to Bangkok.") tMove = Date.now();
  if (room.table.log[0] === "Rita bought Bangkok for £130.") tBuy = Date.now();
  if (!domeShot) {
    const dome = (await page.locator('[data-testid="space-bubble"]').allTextContents()).join(" | ");
    if (/moves to Bangkok/.test(dome)) {
      await page.screenshot({ path: `${OUT}/bot-hold-dome-moves-to.png` });
      domeShot = true;
    }
  }
  await sleep(100);
}
check("bot buys Bangkok and the picture announcement shows it", tBuy !== null, `log=${room.table.log[0]}`);
const buyGap = tMove !== null && tBuy !== null ? tBuy - tMove : -1;
check("bot waited out the dome hold before buying (gap >= 2000ms)", buyGap >= 2000, `gap=${buyGap}ms`);
check("dome bubble was seen on screen while showing", domeShot);
bubble = await waitBubbleText(/Rita bought Bangkok/, 20000);
check("picture announcement shows the buy", Boolean(bubble), bubble ?? "no bubble");
names = await announceNames();
const rita = names.find((n) => n.text === "Rita");
check("yellow name renders darkened gold (readable)", rita?.color === GOLD, JSON.stringify(rita));
check("yellow name is bold", rita?.weight === "700", JSON.stringify(rita));
await sleep(500);
await page.screenshot({ path: `${OUT}/bot-hold-picture-rita-buys.png` });

// 1.3 Auction trade: both players own a property, so the trade line names both.
await waitFor(async () => {
  room = await pollRoom(room1.code, room1.playerId);
  return room.table.turn === 0 && room.table.phase === "turn" ? true : null;
}, 20000);
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "godMove", space: 24 } });
room = await pollRoom(room1.code, room1.playerId);
// One trading rival (Rita) means openAuction pre-sets the partner and
// opens at step "lander"; with several rivals it would open at "who".
const opensAtWho = room.table.auction?.step === "who";
check("auction opens on the Auction space", room.table.phase === "auction" && (opensAtWho || (room.table.auction?.step === "lander" && room.table.auction?.partnerId === "bot-1")), `phase=${room.table.phase} step=${room.table.auction?.step} partner=${room.table.auction?.partnerId}`);
if (opensAtWho) {
  await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "auctionWho", playerId: "bot-1" } });
}
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "auctionSelect", space: 3 } });
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "auctionConfirm" } });
// The bot picks its property and confirms; wait for the accept step.
const accepted = await waitFor(async () => {
  room = await pollRoom(room1.code, room1.playerId);
  return room.table.auction?.step === "accept" ? true : null;
}, 20000);
check("bot offers its property (accept step)", Boolean(accepted), `step=${room.table.auction?.step}`);
await api({ action: "act", code: room1.code, playerId: room1.playerId, command: { type: "auctionConfirm" } });
room = await pollRoom(room1.code, room1.playerId);
check("trade line is the latest log", room.table.log[0] === "Kiren and Rita trade and each collect £100.", room.table.log[0] ?? "");
bubble = await waitBubbleText(/trade and each collect/);
check("picture announcement shows the trade", Boolean(bubble), bubble ?? "no bubble");
names = await announceNames();
const kiren2 = names.find((n) => n.text === "Kiren");
const rita2 = names.find((n) => n.text === "Rita");
const plain = names.find((n) => /trade and each collect/.test(n.text));
check("trade line: Kiren in red", kiren2?.color === RED, JSON.stringify(kiren2));
check("trade line: Rita in darkened gold", rita2?.color === GOLD, JSON.stringify(rita2));
check("trade line: plain text stays ink #141414", plain?.color === INK, JSON.stringify(plain));
await sleep(500);
await page.screenshot({ path: `${OUT}/bot-hold-picture-trade.png` });

// ---------- Room 2: dome hold in a live room, chest phase ----------
// NOTE: the "Party Chest:" line itself never renders as a bubble — during
// chest phase ChestPlay replaces the whole board track (Table.tsx:395),
// so both bubbles are unmounted. That is pre-existing, not this batch:
// the visual dome proof is the moves-to bubble in room 1 above. Here the
// live proof is the server timing: the bot must not mark Ready until the
// 2500ms hold has passed.
const room2 = await newRoom(1);
check("room 2 created (host + 1 bot)", Boolean(room2.code), JSON.stringify(room2));
await api({ action: "act", code: room2.code, playerId: room2.playerId, command: { type: "settings", ...(await pollRoom(room2.code, room2.playerId)).table.settings, god: true } });
await api({ action: "act", code: room2.code, playerId: room2.playerId, command: { type: "start" } });
await api({ action: "act", code: room2.code, playerId: room2.playerId, command: { type: "godMove", space: 2 } });
// Tight 100ms API poll: when does the chest line first appear, and when
// does the bot first mark Ready? The gap must cover the 2500ms hold.
let tAnnounce = null;
let tReady = null;
const loopEnd = Date.now() + 20000;
while (Date.now() < loopEnd && tReady === null) {
  room = await pollRoom(room2.code, room2.playerId);
  if (tAnnounce === null && (room.table.log[0] ?? "").startsWith("Party Chest: ")) tAnnounce = Date.now();
  if (room.table.chest?.ready.includes("bot-1")) tReady = Date.now();
  await sleep(100);
}
check("chest line appeared", tAnnounce !== null, `tAnnounce=${tAnnounce}`);
check("bot marked Ready", tReady !== null, `tReady=${tReady}`);
const gap = tAnnounce !== null && tReady !== null ? tReady - tAnnounce : -1;
check("bot waited out the dome hold before Ready (gap >= 2000ms)", gap >= 2000, `gap=${gap}ms`);

check("zero page/console errors", errors.length === 0, errors.join(" ; "));
console.log(`\n${passed} passed, ${failed} failed`);
await browser.close();
if (failed) process.exit(1);
