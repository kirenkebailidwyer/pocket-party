// Spin or Cash batch UI + screenshots. Server on :3100 with fresh build.
// Poll responses are mutated to each stage (round-10 spin is otherwise
// 10 rounds away); game logic itself is covered by spin-batch-test.mjs.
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

// TV room, two players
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
  t.seats[0].rentShield = 3; t.seats[0].walkiesCards = 1;
  // Kiren: Brixton, Radlett (red), Tesco. Sofia: Bangkok, Paris, Hong Kong (purple set), M&S
  [1, 31, 13].forEach((i) => { t.lots[i].owner = p1; });
  [4, 25, 27, 29].forEach((i) => { t.lots[i].owner = p2; });
  t.lots[31].super = 1;
  t.log = ["Spin or Cash! Kiren lands on Go."]; t.logAt = Date.now(); t.logSpace = 0;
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
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.action === "poll") {
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ room: stageTable(mutate), serverNow: Date.now() }) });
    } else {
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ room: stageTable(mutate), serverNow: Date.now() }) });
    }
  });
  await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
  await sleep(900);
  return page;
}
const tv = await openPage({ width: 1280, height: 720 }, screenId, "TV", true);
const phone = await openPage({ width: 390, height: 844 }, p1, "Kiren", false);
const phone2 = await openPage({ width: 390, height: 844 }, p2, "Sofia", false);

async function shot(page, name) { await sleep(700); await page.screenshot({ path: `${OUT}/monoparty-batch-${name}.png` }); }

// Go pause collect on TV
mutate = spinStage("collect", { message: "Kiren lands on Go." });
await sleep(1400); await shot(tv, "go-pause-tv");
check("go pause centre visible TV", await tv.locator('[data-testid="spin-centre"][data-stage="collect"]').count() === 1);
// Mini spinner choice TV + phone buttons only
mutate = spinStage("choice");
await sleep(1400); await shot(tv, "mini-spinner-tv"); await shot(phone, "phone-buttons");
check("mini spinner on TV only", await tv.locator('[data-testid="spin-reel"]').count() === 1 && await phone.locator('[data-testid="spin-reel"]').count() === 0);
check("phone SPIN/CASH buttons", await phone.locator('[data-testid="spin-spin"]').count() === 1 && await phone.locator('[data-testid="spin-cash"]').count() === 1);
const centre = await tv.locator('[data-testid="spin-centre"]').boundingBox();
const board = await tv.locator('[data-testid="board"]').boundingBox();
check("spin centre inside property ring", centre.x > board.x + board.width * 0.1 && centre.x + centre.width < board.x + board.width * 0.9 && centre.y > board.y + board.height * 0.1, JSON.stringify({ centre, board }));
check("tv board square 720p", Math.abs(board.width - board.height) < 2, JSON.stringify(board));
// Gold reveal
mutate = spinStage("gold");
await sleep(1400); await shot(tv, "gold-reveal-tv");
// Wheel spinning + phone STOP
mutate = spinStage("wheel");
await sleep(1400); await shot(tv, "wheel-tv"); await shot(phone, "phone-stop");
check("wheel + STOP button", await tv.locator(".spin-wheel").count() === 1 && await phone.locator('[data-testid="spin-stop"]').count() === 1);
// Happy + sad results with stickers
mutate = spinStage("result", { result: 4, happy: true, message: "Spin or Cash: Kiren wins GOLD £1,000!" });
await sleep(1400); await shot(tv, "happy-result-tv");
check("happy sticker", (await tv.locator('[data-testid="spin-result"] img').getAttribute("src"))?.includes("01.webp"));
mutate = spinStage("result", { result: 3, happy: false, message: "Spin or Cash: Kiren goes straight to Walkies." });
await sleep(1400); await shot(tv, "sad-result-tv");
check("sad sticker", (await tv.locator('[data-testid="spin-result"] img').getAttribute("src"))?.includes("03.webp"));
// Pick stage phone list
mutate = spinStage("pick", { result: 6, pickKind: "freebuild", message: "Spin or Cash: Kiren wins a free build! Choose a property." });
await sleep(1400); await shot(phone, "phone-pick");
check("pick list on phone", await phone.locator('[data-testid^="spin-pick-"]').count() >= 2);
// Effects chips TV rail + phone
mutate = (t) => { t.phase = "turn"; };
await sleep(1400); await shot(tv, "effects-tv");
check("effect chips on TV rail", (await tv.locator(".effect-chips").first().textContent())?.includes("rent 3"));

// Auction TV flow screenshots
const auctionStage = (step, extra = {}) => (t) => {
  t.phase = "auction";
  t.auction = { landerId: p1, partnerId: null, step, pick: null, landerSpace: null, partnerSpace: null, forced: true, acceptBy: "partner", tvFlow: true, ...extra };
  t.log = ["Kiren landed on Auction."]; t.logSpace = 24;
};
mutate = auctionStage("offer");
await sleep(1400); await shot(phone, "auction-offer-phone"); await shot(tv, "auction-tv-boxes");
check("auction/pass stacked", await phone.locator('[data-testid="auction-start"]').count() === 1 && await phone.locator('[data-testid="auction-pass"]').count() === 1);
mutate = auctionStage("lander");
await sleep(1400); await shot(phone, "auction-own-stacks-phone");
check("own colour stacks", await phone.locator('[data-testid^="auction-stack-"]').count() >= 2);
mutate = auctionStage("who", { landerSpace: 31 });
await sleep(1400); await shot(phone, "auction-players-phone"); await shot(tv, "auction-tv-filled");
check("player list dots+count", (await phone.locator(`[data-testid="auction-who-${p2}"]`).textContent())?.includes("4 properties"));
await phone.locator(`[data-testid="auction-who-${p2}"]`).click(); await sleep(500);
await shot(phone, "auction-colours-phone");
check("colour boxes", await phone.locator('[data-testid^="auction-colour-"]').count() >= 2);
await phone.locator('[data-testid="auction-colour-purple"]').click(); await sleep(500);
await shot(phone, "auction-properties-phone");
check("full-set greyed explained", (await phone.locator('[data-testid="auction-pick-25"]').textContent())?.includes("Complete set"));
await phone.locator('[data-testid="auction-colour-shops"]').click().catch(() => {});
await sleep(400);
await phone.locator('[data-testid="auction-pick-29"]').click(); await sleep(500);
await shot(phone, "auction-detail-phone");
check("detail pass/confirm", await phone.locator('[data-testid="auction-detail-confirm"]').count() === 1);
mutate = auctionStage("accept", { partnerId: p2, landerSpace: 31, partnerSpace: 29 });
await sleep(1400); await shot(phone2, "auction-accept-phone2"); await shot(tv, "auction-tv-accept");
check("other player pass/confirm", await phone2.locator('[data-testid="auction-accept"]').count() === 1 && await phone2.locator('[data-testid="auction-decline"]').count() === 1);
const card = await tv.locator(".auction-card").first().boundingBox();
check("tv auction long rectangle", card.height > card.width * 1.2, JSON.stringify(card));
// Controller no scroll at 660
await phone.setViewportSize({ width: 390, height: 660 }); await sleep(800);
const scroll = await phone.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: window.innerHeight, bw: document.body.scrollWidth }));
check("controller no scroll 660", scroll.sh <= scroll.ih + 1, JSON.stringify(scroll));
await phone.setViewportSize({ width: 390, height: 844 });

// Card colours: controller stacks (Radlett red) — turn phase shows stacks
mutate = (t) => { t.phase = "turn"; };
await sleep(3500); await shot(phone, "card-colours-phone");
const radlettBand = await phone.evaluate(() => {
  const els = [...document.querySelectorAll(".ctrl-mini-deed, .ctrl-stack-card, [class*=mini]")];
  return els.map((e) => e.textContent + "|" + getComputedStyle(e).backgroundColor).join(";");
});
console.log("stack bands:", radlettBand.slice(0, 300));

// Announcement tails left/middle/right (text bubble)
for (const [name, space] of [["left", 16], ["middle", 24], ["right", 6]]) {
  mutate = (t) => { t.phase = "turn"; t.log = ["Kiren rolls a 4."]; t.logSpace = space; t.logAt = Date.now(); };
  // rolls line is suppressed; use a plain line instead
  mutate = (t) => { t.phase = "turn"; t.log = [`Spin or Cash next round! (${name})`]; t.logSpace = space; t.logAt = Date.now(); };
  await sleep(1600);
  const slot = await tv.locator(".space-bubble").getAttribute("data-slot").catch(() => null);
  await shot(tv, `tails-${name}-tv`);
  check(`bubble ${name} tail`, slot === name, `slot=${slot}`);
}

// Non-TV spinner on phone board
const soloId = crypto.randomUUID(), solo2 = crypto.randomUUID();
const solo = await api({ action: "create", name: "Kiren", playerId: soloId });
await api({ action: "join", code: solo.room.code, name: "Sofia", playerId: solo2 });
await api({ action: "act", code: solo.room.code, playerId: soloId, command: { type: "settings", ...SETTINGS } });
await api({ action: "act", code: solo.room.code, playerId: soloId, command: { type: "start" } });
const soloRoom = (await api({ action: "poll", code: solo.room.code, playerId: soloId })).room;
mutate = spinStage("choice");
const soloPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
await soloPage.addInitScript(({ id, code }) => { sessionStorage.setItem("pp-player", id); sessionStorage.setItem(`pp-room-${code}`, "Kiren"); }, { id: soloId, code: solo.room.code });
await soloPage.route("**/api/rooms", async (route) => {
  const room = JSON.parse(JSON.stringify(soloRoom));
  const t = room.table; t.phase = "spin"; t.turn = 0; t.lap = 9; t.rev += 1000;
  t.spin = { seatId: soloId, stage: "choice", remaining: 2, dest: 2, gold: 4, result: null, happy: true, message: "Spin or Cash!", startedAt: Date.now() };
  t.seats[0].pos = 0;
  await route.fulfill({ contentType: "application/json", body: JSON.stringify({ room, serverNow: Date.now() }) });
});
await soloPage.goto(`${BASE}?room=${solo.room.code}`, { waitUntil: "networkidle" });
await sleep(1600);
await soloPage.screenshot({ path: `${OUT}/monoparty-batch-non-tv-spinner-phone.png` });
check("non-TV spinner on phone board + buttons", await soloPage.locator('[data-testid="spin-centre"]').count() === 1 && await soloPage.locator('[data-testid="spin-spin"]').count() === 1);
const sb = await soloPage.locator('[data-testid="board"]').boundingBox();
check("phone board 378", Math.round(sb.width) === 378 && Math.round(sb.height) === 378, JSON.stringify(sb));
// Settings toggle screenshot (lobby)
const lobbyId = crypto.randomUUID();
const lobby = await api({ action: "create", name: "Kiren", playerId: lobbyId });
const lobbyPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
await lobbyPage.addInitScript(({ id, code }) => { sessionStorage.setItem("pp-player", id); sessionStorage.setItem(`pp-room-${code}`, "Kiren"); }, { id: lobbyId, code: lobby.room.code });
await lobbyPage.goto(`${BASE}?room=${lobby.room.code}`, { waitUntil: "networkidle" });
await sleep(1200);
check("settings spin toggle", await lobbyPage.locator('[data-testid="spin-cash-on"]').count() === 1);
await lobbyPage.locator('[data-testid="spin-cash-on"]').scrollIntoViewIfNeeded();
await lobbyPage.screenshot({ path: `${OUT}/monoparty-batch-settings-toggle.png` });

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
