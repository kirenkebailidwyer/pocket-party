// Cash or Spin look fix UI + screenshots. Server on :3100, fresh build.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:3100";
const OUT = "/home/hatch/workspace";
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}
const SETTINGS = { goal: 5000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chat: true, god: false, spinCash: true };
const screenId = crypto.randomUUID(), p1 = crypto.randomUUID(), p2 = crypto.randomUUID();
const created = await api({ action: "create", tv: true, playerId: screenId });
const code = created.room.code;
await api({ action: "join", code, name: "Kiren", playerId: p1 });
await api({ action: "join", code, name: "Sofia", playerId: p2 });
await api({ action: "act", code, playerId: screenId, command: { type: "settings", ...SETTINGS } });
await api({ action: "act", code, playerId: screenId, command: { type: "start" } });
const baseRoom = (await api({ action: "poll", code, playerId: screenId })).room;
let mutate = (t) => {};
function stageTable(mut) {
  const room = JSON.parse(JSON.stringify(baseRoom));
  const t = room.table;
  t.phase = "turn"; t.turn = 0; t.lap = 9; t.rev = (t.rev ?? 0) + 1000;
  t.seats[0].pos = 0; t.seats[0].cash = 1450; t.seats[1].cash = 1200;
  [1, 31, 13].forEach((i) => { t.lots[i].owner = p1; });
  [4, 25, 27, 29].forEach((i) => { t.lots[i].owner = p2; });
  t.log = ["Cash or Spin! Kiren lands on Go."]; t.logAt = Date.now(); t.logSpace = 0;
  mut(t);
  return room;
}
const spinStage = (stage, extra = {}) => (t) => {
  t.phase = "spin";
  t.spin = { seatId: p1, stage, remaining: 2, dest: 2, gold: 4, result: null, happy: true, message: "Spin or Cash!", startedAt: Date.now(), ...extra };
};
const browser = await chromium.launch();
async function openPage(viewport, id, name, tv) {
  const page = await browser.newPage({ viewport });
  await page.addInitScript(({ id, code, name, tv }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${code}`, name);
    if (tv) sessionStorage.setItem(`pp-tv-${code}`, "1");
  }, { id, code, name, tv });
  await page.route("**/api/rooms", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ room: stageTable(mutate), serverNow: Date.now() }) });
  });
  await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
  await sleep(900);
  return page;
}
const tv = await openPage({ width: 1280, height: 720 }, screenId, "TV", true);
const phone = await openPage({ width: 390, height: 844 }, p1, "Kiren", false);
const pct = (box, board) => ({
  left: +(((box.x - board.x) / board.width) * 100).toFixed(1),
  top: +(((box.y - board.y) / board.height) * 100).toFixed(1),
  width: +((box.width / board.width) * 100).toFixed(1),
  height: +((box.height / board.height) * 100).toFixed(1),
});
async function geom(page) {
  const board = await page.locator('[data-testid="board"]').boundingBox();
  const sign = await page.locator('[data-testid="spin-sign"]').boundingBox().catch(() => null);
  const centre = await page.locator('[data-testid="spin-centre"]').boundingBox().catch(() => null);
  return { board, sign: sign && pct(sign, board), centre: centre && pct(centre, board), boardPx: [Math.round(board.width), Math.round(board.height)] };
}

// Choice / mini spinner TV
mutate = spinStage("choice");
await sleep(1500);
await tv.screenshot({ path: `${OUT}/monoparty-spinlook-mini-tv.png` });
let g = await geom(tv);
console.log("TV choice geom", JSON.stringify(g));
check("sign text CASH OR SPIN", (await tv.locator('[data-testid="spin-sign"]').textContent())?.trim() === "CASH OR SPIN");
check("sign over MONOPARTY sign geometry", Math.abs(g.sign.left - 15.4) < 0.6 && Math.abs(g.sign.top - 16.5) < 0.6 && Math.abs(g.sign.width - 69.6) < 1.5 && Math.abs(g.sign.height - 11.2) < 0.6, JSON.stringify(g.sign));
check("box gap to tiles all round", g.centre.left > 13 && g.centre.left + g.centre.width < 87 && g.centre.top > 29 && g.centre.top + g.centre.height < 84, JSON.stringify(g.centre));
const signStyle = await tv.evaluate(() => { const e = document.querySelector('[data-testid="spin-sign"]'); const c = getComputedStyle(e); return { font: c.fontFamily, size: parseFloat(c.fontSize), bg: c.backgroundImage }; });
console.log("sign style", JSON.stringify(signStyle));
check("sign Lilita display font", /Lilita/.test(signStyle.font), signStyle.font);
const boxStyle = await tv.evaluate(() => { const e = document.querySelector('[data-testid="spin-centre"]'); const c = getComputedStyle(e); return { bg: c.backgroundColor, border: c.borderTopWidth + " " + c.borderTopColor, radius: c.borderTopLeftRadius, font: c.fontFamily }; });
console.log("box style", JSON.stringify(boxStyle));
check("announcement-style translucent box", boxStyle.bg === "rgba(255, 255, 255, 0.78)" && boxStyle.border.startsWith("3px"), JSON.stringify(boxStyle));
check("box text game font Nunito", /Nunito/.test(boxStyle.font), boxStyle.font);
check("tv board square 720p", Math.abs(g.board.width - g.board.height) < 2, JSON.stringify(g.boardPx));
check("phone buttons only TV mode", await phone.locator('[data-testid="spin-centre"]').count() === 0 && await phone.locator('[data-testid="spin-spin"]').count() === 1);

// Wheel mid-spin: arrow rotating, bulbs chasing
mutate = spinStage("wheel");
await sleep(1500);
const arrow1 = await tv.evaluate(() => getComputedStyle(document.querySelector(".spin-arrow")).transform);
await sleep(350);
const arrow2 = await tv.evaluate(() => getComputedStyle(document.querySelector(".spin-arrow")).transform);
await tv.screenshot({ path: `${OUT}/monoparty-spinlook-wheel-tv.png` });
const bulbs = await tv.evaluate(() => [...document.querySelectorAll(".spin-bulb")].map((b) => getComputedStyle(b).backgroundColor));
const bulbAnim = await tv.evaluate(() => { const b = document.querySelector(".spin-bulb"); const c = getComputedStyle(b); return { name: c.animationName, dur: c.animationDuration, count: document.querySelectorAll(".spin-bulb").length }; });
console.log("arrow", arrow1, "->", arrow2, "bulbs", JSON.stringify(bulbAnim), "lit sample", bulbs.filter((b) => b === "rgb(255, 194, 71)").length);
check("golden arrow spinning", arrow1 !== arrow2 && arrow1 !== "none");
check("21 bulbs all round chasing", bulbAnim.count === 21 && bulbAnim.name === "spin-bulb-chase" && bulbAnim.dur === "1.4s", JSON.stringify(bulbAnim));
g = await geom(tv);
check("wheel box gap kept", g.centre.left > 13 && g.centre.top + g.centre.height < 84, JSON.stringify(g.centre));

// Result announcement = normal announcement size/font
mutate = spinStage("result", { result: 4, happy: true, message: "Spin or Cash: Kiren wins GOLD £1,000!" });
await sleep(1500);
await tv.screenshot({ path: `${OUT}/monoparty-spinlook-happy-tv.png` });
const resBox = await tv.locator('[data-testid="spin-result"]').boundingBox();
const board = await tv.locator('[data-testid="board"]').boundingBox();
const resPct = pct(resBox, board);
const resFont = await tv.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-testid="spin-result"] .bubble')).fontSize));
console.log("result announce", JSON.stringify(resPct), "font", resFont);
check("result announce ~66x39 like others", Math.abs(resPct.width - 66.1) < 1.5 && Math.abs(resPct.height - 38.9) < 1.2, JSON.stringify(resPct));
mutate = spinStage("result", { result: 3, happy: false, message: "Spin or Cash: Kiren goes straight to Walkies." });
await sleep(1500);
await tv.screenshot({ path: `${OUT}/monoparty-spinlook-sad-tv.png` });
check("sad sticker", (await tv.locator('[data-testid="spin-result"] img').getAttribute("src"))?.includes("03.webp"));
// Normal picture announcement for comparison
mutate = (t) => { t.phase = "turn"; t.log = ["Kiren paid £60 rent to Sofia."]; t.logAt = Date.now(); t.logSpace = 31; };
await sleep(1800);
const ann = await tv.locator(".announce").boundingBox().catch(() => null);
if (ann) {
  const annPct = pct(ann, board);
  const annFont = await tv.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".announce .bubble")).fontSize));
  console.log("normal announce", JSON.stringify(annPct), "font", annFont);
  check("result matches normal announce size/font", Math.abs(annPct.width - resPct.width) < 0.6 && Math.abs(annPct.height - resPct.height) < 0.6 && annFont === resFont);
} else check("normal announce shown", false, "no .announce");

// TV 1080p
await tv.setViewportSize({ width: 1920, height: 1080 });
mutate = spinStage("wheel");
await sleep(1500);
await tv.screenshot({ path: `${OUT}/monoparty-spinlook-wheel-tv1080.png` });
g = await geom(tv);
console.log("TV1080 geom", JSON.stringify(g));
check("tv board square 1080p + sign geometry", Math.abs(g.board.width - g.board.height) < 2 && Math.abs(g.sign.left - 15.4) < 0.6 && Math.abs(g.sign.width - 69.6) < 1.5, JSON.stringify(g));

// Non-TV phone board at 844/684/660
const soloId = crypto.randomUUID(), solo2 = crypto.randomUUID();
const solo = await api({ action: "create", name: "Kiren", playerId: soloId });
await api({ action: "join", code: solo.room.code, name: "Sofia", playerId: solo2 });
await api({ action: "act", code: solo.room.code, playerId: soloId, command: { type: "settings", ...SETTINGS } });
await api({ action: "act", code: solo.room.code, playerId: soloId, command: { type: "start" } });
const soloRoom = (await api({ action: "poll", code: solo.room.code, playerId: soloId })).room;
let soloStage = "choice";
const soloPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
await soloPage.addInitScript(({ id, code }) => { sessionStorage.setItem("pp-player", id); sessionStorage.setItem(`pp-room-${code}`, "Kiren"); }, { id: soloId, code: solo.room.code });
await soloPage.route("**/api/rooms", async (route) => {
  const room = JSON.parse(JSON.stringify(soloRoom));
  const t = room.table; t.phase = "spin"; t.turn = 0; t.lap = 9; t.rev += 1000;
  t.spin = { seatId: soloId, stage: soloStage, remaining: 2, dest: 2, gold: 4, result: null, happy: true, message: "Spin or Cash!", startedAt: Date.now() };
  t.seats[0].pos = 0;
  await route.fulfill({ contentType: "application/json", body: JSON.stringify({ room, serverNow: Date.now() }) });
});
await soloPage.goto(`${BASE}?room=${solo.room.code}`, { waitUntil: "networkidle" });
await sleep(1600);
await soloPage.screenshot({ path: `${OUT}/monoparty-spinlook-mini-phone.png` });
for (const h of [844, 684, 660]) {
  await soloPage.setViewportSize({ width: 390, height: h });
  await sleep(900);
  const gg = await geom(soloPage);
  console.log(`phone ${h} geom`, JSON.stringify(gg));
  check(`phone board 378 @${h}`, gg.boardPx[0] === 378 && gg.boardPx[1] === 378, JSON.stringify(gg.boardPx));
  check(`phone sign+box gap @${h}`, Math.abs(gg.sign.left - 15.4) < 0.8 && gg.centre.left > 13 && gg.centre.top + gg.centre.height < 84, JSON.stringify(gg));
}
await soloPage.setViewportSize({ width: 390, height: 844 });
soloStage = "wheel";
await sleep(1600);
await soloPage.screenshot({ path: `${OUT}/monoparty-spinlook-wheel-phone.png` });
check("non-TV wheel + STOP on phone", await soloPage.locator(".spin-wheel").count() === 1 && await soloPage.locator('[data-testid="spin-stop"]').count() === 1);

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
