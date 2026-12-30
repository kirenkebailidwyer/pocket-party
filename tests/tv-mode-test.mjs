// TV Mode tests.
// Server part (rigged dice, no browser): node --experimental-strip-types tests/tv-mode-test.mjs
// UI part (needs the local server): node tests/tv-mode-test.mjs --ui
// Run both with: node --experimental-strip-types tests/tv-mode-test.mjs --ui
import { emptyTable, apply, addSeat } from "../src/shared/board.ts";
import { ACTIVE_IDS } from "../src/shared/party.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

const rng = () => 0.5;
function rigged(...values) {
  let i = 0;
  return () => values[i++ % values.length];
}
let clock = Date.now();
function rollAt(t, playerId, ...values) {
  clock += 2000;
  apply(t, playerId, { type: "roll" }, clock, rng, rigged(...values));
}
function throws(fn) {
  try { fn(); return ""; } catch (error) { return error instanceof Error ? error.message : String(error); }
}

const SETTINGS = {
  goal: 5000, rounds: 30, rentInJail: true, floor: -500,
  sellToSurvive: false, partyChest: true, chestInstead: "fortune",
  chestGames: [...ACTIVE_IDS], chat: true, twoDice: false,
};

// --- 1. A TV room has no host seat; the host is the screen ---
{
  const t = emptyTable("screen1", "TV", Date.now(), true);
  check("TV room is flagged tv with the screen registered", t.tv === true && (t.screens ?? []).includes("screen1"), JSON.stringify({ tv: t.tv, screens: t.screens }));
  check("TV room starts with no seats", t.seats.length === 0, `seats=${t.seats.length}`);
  const normal = emptyTable("host1", "Kiren", Date.now());
  check("normal room is not tv and keeps its host seat", normal.tv !== true && normal.seats.length === 1, `tv=${normal.tv} seats=${normal.seats.length}`);
}

// --- 2. Six seats in TV mode, orange is the sixth colour ---
{
  const now = Date.now();
  const t = emptyTable("screen1", "TV", now, true);
  const names = ["Kiren", "Sofia", "Marcus", "Priya", "Leo", "Nia"];
  for (let i = 0; i < 6; i += 1) addSeat(t, `p${i + 1}`, names[i], now);
  check("TV mode seats six players", t.seats.length === 6, `seats=${t.seats.length}`);
  check("sixth seat gets the orange colour", t.seats[5].hue === "#f2762e", `hue=${t.seats[5].hue}`);
  check("all six colours are distinct", new Set(t.seats.map((seat) => seat.hue)).size === 6, t.seats.map((seat) => seat.hue).join(","));
  const err = throws(() => addSeat(t, "p7", "Extra", now));
  check("seventh player is turned away in TV mode", err.includes("6 players"), err);
  const normal = emptyTable("host1", "Kiren", now);
  addSeat(normal, "p2", "Sofia", now);
  addSeat(normal, "p3", "Marcus", now);
  addSeat(normal, "p4", "Priya", now);
  const errNormal = throws(() => addSeat(normal, "p5", "Leo", now));
  check("normal game still caps at four players", errNormal.includes("4 players"), errNormal);
}

// --- 3. The screen host sets the table and starts it; it cannot play ---
{
  const now = Date.now();
  const t = emptyTable("screen1", "TV", now, true);
  addSeat(t, "p1", "Kiren", now);
  addSeat(t, "p2", "Sofia", now);
  apply(t, "screen1", { type: "settings", ...SETTINGS, twoDice: true }, now, rng);
  check("screen host changes settings (two dice on)", t.settings.twoDice === true, `twoDice=${t.settings.twoDice}`);
  apply(t, "screen1", { type: "start" }, now, rng);
  check("screen host starts the game", t.phase === "turn" && t.seats.length === 2, `phase=${t.phase}`);
  check("six starting cash values are dealt (two shown)", t.seats.every((seat) => [1000, 1050, 1100, 1150, 1200, 1250].includes(seat.cash)), t.seats.map((seat) => seat.cash).join(","));
  const err = throws(() => apply(t, "screen1", { type: "roll" }, now + 2000, rng, rigged(3)));
  check("screen host cannot roll (no seat, no turn)", err.length > 0, err);
  const errBuy = throws(() => apply(t, "screen1", { type: "buy" }, now + 2000, rng));
  check("screen host cannot buy", errBuy.length > 0, errBuy);
}

// --- 4. Six distinct starting cash values in a full TV room ---
{
  const now = Date.now();
  const t = emptyTable("screen1", "TV", now, true);
  for (let i = 0; i < 6; i += 1) addSeat(t, `p${i + 1}`, `Player ${i + 1}`, now);
  apply(t, "screen1", { type: "start" }, now, rng);
  const cashes = t.seats.map((seat) => seat.cash).sort((a, b) => a - b);
  check("six players get six distinct starting cash values", JSON.stringify(cashes) === JSON.stringify([1000, 1050, 1100, 1150, 1200, 1250]), cashes.join(","));
}

// --- 5. TV auction: lander picks both sides, Player B decides ---
function tvAuctionTable() {
  const now = Date.now();
  const t = emptyTable("screen1", "TV", now, true);
  addSeat(t, "p1", "Kiren", now);
  addSeat(t, "p2", "Sofia", now);
  apply(t, "screen1", { type: "settings", ...SETTINGS }, now, rng);
  apply(t, "screen1", { type: "start" }, now, rng);
  // Brixton (1) for Kiren, Hackney (3) for Sofia. Kiren stands on Essex (23),
  // one step from the Auction space (24).
  t.lots[1].owner = "p1";
  t.lots[3].owner = "p2";
  const kiren = t.seats.find((seat) => seat.id === "p1");
  kiren.pos = 23;
  t.turn = t.seats.findIndex((seat) => seat.id === "p1");
  rollAt(t, "p1", 1);
  return t;
}
{
  const t = tvAuctionTable();
  check("landing on Auction in TV mode opens Auction/Pass offer", t.phase === "auction" && t.auction?.forced === true && t.auction?.step === "offer", `phase=${t.phase} step=${t.auction?.step} forced=${t.auction?.forced}`);
  check("TV auction accept step belongs to the partner (Player B)", t.auction?.acceptBy === "partner", `acceptBy=${t.auction?.acceptBy}`);
  apply(t, "p1", { type: "auctionStart" }, clock, rng);
  apply(t, "p1", { type: "auctionSelect", space: 1 }, clock, rng);
  apply(t, "p1", { type: "auctionConfirm" }, clock, rng);
  check("lander picks their own property, then who", t.auction?.step === "who" && t.auction?.landerSpace === 1, `step=${t.auction?.step} landerSpace=${t.auction?.landerSpace}`);
  apply(t, "p1", { type: "auctionPickPartner", playerId: "p2", space: 3 }, clock, rng);
  check("lander picking a rival's property sets the partner", t.auction?.partnerId === "p2" && t.auction?.partnerSpace === 3, `partnerId=${t.auction?.partnerId} partnerSpace=${t.auction?.partnerSpace}`);
  check("confirm moves the auction to the accept step", t.auction?.step === "accept" && t.auction?.partnerSpace === 3, `step=${t.auction?.step} partnerSpace=${t.auction?.partnerSpace}`);
  const err = throws(() => apply(t, "p1", { type: "auctionConfirm" }, clock, rng));
  check("the lander cannot accept the swap in TV mode (Player B decides)", err.length > 0, err);
  apply(t, "p2", { type: "auctionConfirm" }, clock, rng);
  check("Player B accepts: the properties swap and the game resumes", t.lots[1].owner === "p2" && t.lots[3].owner === "p1" && t.phase === "turn", `lots=${t.lots[1].owner},${t.lots[3].owner} phase=${t.phase}`);
}
{
  const t = tvAuctionTable();
  apply(t, "p1", { type: "auctionStart" }, clock, rng);
  apply(t, "p1", { type: "auctionSelect", space: 1 }, clock, rng);
  apply(t, "p1", { type: "auctionConfirm" }, clock, rng);
  apply(t, "p1", { type: "auctionPickPartner", playerId: "p2", space: 3 }, clock, rng);
  apply(t, "p2", { type: "auctionPass" }, clock, rng);
  check("Player B declines: no trade, the game resumes", t.lots[1].owner === "p1" && t.lots[3].owner === "p2" && t.phase === "turn" && t.auction === null, `lots=${t.lots[1].owner},${t.lots[3].owner} phase=${t.phase}`);
}

// --- 6. Normal auction unchanged: the lander still decides the swap ---
{
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now);
  addSeat(t, "p2", "Sofia", now);
  apply(t, "host1", { type: "settings", ...SETTINGS }, now, rng);
  apply(t, "host1", { type: "start" }, now, rng);
  t.lots[1].owner = "host1";
  t.lots[3].owner = "p2";
  const kiren = t.seats.find((seat) => seat.id === "host1");
  kiren.pos = 23;
  t.turn = t.seats.findIndex((seat) => seat.id === "host1");
  rollAt(t, "host1", 1);
  check("normal auction opens (not forced, lander decides)", t.phase === "auction" && t.auction?.forced !== true && t.auction?.acceptBy !== "partner", `phase=${t.phase} forced=${t.auction?.forced} acceptBy=${t.auction?.acceptBy}`);
  apply(t, "host1", { type: "auctionSelect", space: 1 }, clock, rng);
  apply(t, "host1", { type: "auctionConfirm" }, clock, rng);
  apply(t, "p2", { type: "auctionSelect", space: 3 }, clock, rng);
  apply(t, "p2", { type: "auctionConfirm" }, clock, rng);
  apply(t, "host1", { type: "auctionConfirm" }, clock, rng);
  check("normal auction: the lander accepts and the properties swap", t.lots[1].owner === "p2" && t.lots[3].owner === "host1" && t.phase === "turn", `lots=${t.lots[1].owner},${t.lots[3].owner} phase=${t.phase}`);
}

// --- 7. Play again from the TV ---
{
  const now = Date.now();
  const t = emptyTable("screen1", "TV", now, true);
  addSeat(t, "p1", "Kiren", now);
  addSeat(t, "p2", "Sofia", now);
  apply(t, "screen1", { type: "settings", ...SETTINGS }, now, rng);
  apply(t, "screen1", { type: "start" }, now, rng);
  t.phase = "over";
  t.winnerId = "p1";
  apply(t, "screen1", { type: "again" }, now, rng);
  check("TV host can play again from the game-over screen", t.phase === "turn", `phase=${t.phase}`);
}

// ---------- UI part: host screen + two phones, end to end ----------
if (process.argv.includes("--ui")) {
  const { chromium } = await import("playwright");
  const BASE = "http://127.0.0.1:3000";
  const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const browser = await chromium.launch();
  const errors = [];
  const watch = (page) => {
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });
  };
  // The TV (laptop width) and two phones.
  const tv = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const phone1 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const phone2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(tv); watch(phone1); watch(phone2);

  // TV: menu -> TV Mode -> create the room.
  await tv.goto(BASE, { waitUntil: "networkidle" });
  await tv.locator('[data-testid="menu-tv"]').click();
  await tv.locator('[data-testid="create-tv"]').click();
  await tv.locator('[data-testid="room-code"]').waitFor({ timeout: 5000 });
  const code = ((await tv.locator('[data-testid="room-code"]').textContent()) ?? "").trim();
  check("TV Mode menu creates a TV room with a big code", /^[A-Z0-9]{4}$/.test(code), code);
  check("TV lobby says up to 6 players", ((await tv.locator(".tv-lobby").textContent()) ?? "").includes("Up to 6 players"));
  await tv.screenshot({ path: `${OUT}/tv-lobby.png` });

  // Phones: join with the code, pick colours (phone 2 takes orange).
  async function joinPhone(page, name, colorId) {
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.locator('[data-testid="menu-join"]').click();
    await page.locator('[data-testid="player-name"]').fill(name);
    await page.locator('[data-testid="join-code"]').fill(code);
    await page.locator('[data-testid="join-go"]').click();
    await page.locator('[data-testid="player-list"]').waitFor({ timeout: 5000 });
    if (colorId) {
      await page.locator(`[data-testid="color-${colorId}"]`).click();
      await sleep(400);
    }
  }
  await joinPhone(phone1, "Kiren", null);
  await joinPhone(phone2, "Sofia", "orange");
  check("second phone picks the orange colour", (await phone2.locator('[data-testid="color-orange"]').getAttribute("class"))?.includes("is-on") === true);
  check("TV lobby lists both players", ((await tv.locator('[data-testid="player-list"]').textContent()) ?? "").includes("Kiren") && ((await tv.locator('[data-testid="player-list"]').textContent()) ?? "").includes("Sofia"));
  check("TV lobby shows no colour picker for the screen", (await tv.locator('[data-testid="color-picker"]').count()) === 0);

  // Host starts from the TV.
  await tv.locator('[data-testid="start-game"]').click();
  await phone1.locator('[data-testid="controller"]').waitFor({ timeout: 8000 });
  check("phones become controllers when the game starts", await phone1.locator('[data-testid="controller"]').isVisible() && await phone2.locator('[data-testid="controller"]').isVisible());
  check("TV goes to the board with no Roll button", await tv.locator('[data-testid="board"]').isVisible() && (await tv.locator('[data-testid="roll"]').count()) === 0);
  check("TV shows whose go it is", ((await tv.locator('[data-testid="tv-turn"]').textContent()) ?? "").toLowerCase().includes("’s go"));
  await tv.screenshot({ path: `${OUT}/tv-board.png` });
  await phone1.screenshot({ path: `${OUT}/tv-controller.png` });

  // Roll from the phone whose go it is; the die shows on the TV.
  async function rollFromPhone() {
    for (const page of [phone1, phone2]) {
      const roll = page.locator('[data-testid="roll"]:not([disabled])');
      if (await roll.count()) {
        await roll.first().click();
        return page;
      }
    }
    return null;
  }
  let rolledPage = null;
  for (let i = 0; i < 30 && !rolledPage; i += 1) {
    rolledPage = await rollFromPhone();
    if (!rolledPage) await sleep(500);
  }
  check("a phone rolls on its go", rolledPage !== null);
  if (rolledPage) {
    await sleep(3500);
    const dieCount = await tv.locator('[data-testid="die"]').count();
    check("the die shows on the TV after a phone roll", dieCount >= 1, `dice=${dieCount}`);
    await tv.screenshot({ path: `${OUT}/tv-board-after-roll.png` });
  }

  // Keep rolling until someone lands on a property to buy: the deed slides
  // up on their phone, they buy it, and the mini-deed tucks at the bottom.
  let bought = false;
  for (let round = 0; round < 16 && !bought; round += 1) {
    for (const page of [phone1, phone2]) {
      if (await page.locator('[data-testid="deed-sheet"]').count()) {
        const buy = page.locator('[data-testid="buy"]');
        if (await buy.count()) {
          await page.screenshot({ path: `${OUT}/tv-controller-buy.png` });
          await buy.first().click();
          // The controller's delayed view waits out one poll interval
          // (CTRL_ALIGN_MS, 1500ms) before it shows a newly-seen state,
          // so the bought deed tucks to the bottom ~1.6s after the tap,
          // not at once — wait past that before looking for it.
          await sleep(2200);
          bought = (await page.locator('[data-testid^="card-stack-"]').count()) > 0;
          check("buying slides the deed up, then tucks it in a colour stack at the bottom", bought);
          await page.screenshot({ path: `${OUT}/tv-controller-deed.png` });
        } else {
          // Can't afford it: pass, and keep playing.
          await page.locator('[data-testid="pass"]').first().click();
          await sleep(800);
        }
        break;
      }
    }
    if (bought) break;
    const next = await rollFromPhone();
    if (next) await sleep(3500);
    else await sleep(500);
  }
  check("a property is bought from a phone controller within the game", bought);

  // The other phone's controller shows the same game (standings + turn).
  check("both controllers show the standings", await phone1.locator('[data-testid="ctrl-standings"]').isVisible() && await phone2.locator('[data-testid="ctrl-standings"]').isVisible());
  check("no console errors or page errors in the TV flow", errors.length === 0, errors.slice(0, 5).join(" | "));
  await browser.close();
  console.log(`\ntotal: ${passed} passed, ${failed} failed`);
}

if (failed > 0) process.exit(1);
